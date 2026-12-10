// ============================================================
// Agenda Offline - Service Worker
// ============================================================

const NOME_CACHE = 'agenda-offline-v1';

// Arquivos guardados no cache durante a instalação
const ARQUIVOS_PARA_CACHE = [
  './',
  'index.html',
  'style.css',
  'script.js',
  'sw.js',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
];

// ---------- INSTALL: grava os arquivos no cache ----------
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(NOME_CACHE)
      .then((cache) => cache.addAll(ARQUIVOS_PARA_CACHE))
      .then(() => {
        console.log('[SW] Service Worker instalado e arquivos guardados no cache.');
        return self.skipWaiting(); // ativa sem esperar as abas antigas fecharem
      })
  );
});

// ---------- ACTIVATE: limpa caches antigos ----------
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(nomes.filter((n) => n !== NOME_CACHE).map((n) => caches.delete(n)))
      )
      .then(() => {
        console.log('[SW] Service Worker ativado.');
        return self.clients.claim(); // passa a controlar a página já aberta
      })
  );
});

// ---------- FETCH: rede primeiro, cache quando estiver offline ----------
self.addEventListener('fetch', (evento) => {
  const requisicao = evento.request;
  if (requisicao.method !== 'GET') return;
  if (new URL(requisicao.url).origin !== self.location.origin) return;

  evento.respondWith(
    fetch(requisicao)
      .then((resposta) => {
        // Mantém o cache atualizado com a versão mais recente
        if (resposta.ok) {
          const copia = resposta.clone();
          caches.open(NOME_CACHE).then((cache) => cache.put(requisicao, copia));
        }
        return resposta;
      })
      .catch(() =>
        // Sem rede: responde com o que estiver no cache
        caches.match(requisicao, { ignoreSearch: true }).then((emCache) => {
          if (emCache) return emCache;
          if (requisicao.mode === 'navigate') return caches.match('index.html');
          return Response.error();
        })
      )
  );
});

// ============================================================
// BACKGROUND SYNC - fila de tarefas (IndexedDB)
// O SW não acessa localStorage, por isso a fila fica no IndexedDB.
// ============================================================
const NOME_DB = 'agenda-offline-db';
const STORE_FILA = 'fila-tarefas';
const TAG_SYNC = 'sync-tarefas';

function abrirDB() {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(NOME_DB, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(STORE_FILA, { keyPath: 'id' });
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

function transacao(modo, operacao) {
  return abrirDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_FILA, modo);
        const pedido = operacao(tx.objectStore(STORE_FILA));
        tx.oncomplete = () => {
          db.close();
          resolve(pedido && pedido.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

const guardarNaFila = (tarefa) => transacao('readwrite', (store) => store.put(tarefa));
const listarFila = () => transacao('readonly', (store) => store.getAll());
const removerDaFila = (id) => transacao('readwrite', (store) => store.delete(id));

async function avisarPaginas(mensagem) {
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  janelas.forEach((janela) => janela.postMessage(mensagem));
}

// Envia as tarefas pendentes ao "servidor" (simulado com console.log)
async function sincronizarTarefas() {
  const pendentes = await listarFila();
  if (pendentes.length === 0) {
    console.log('[SW] Sync: nenhuma tarefa pendente.');
    return;
  }

  console.log(`[SW] Sync: enviando ${pendentes.length} tarefa(s) para o servidor simulado...`);
  const enviadas = [];

  for (const tarefa of pendentes) {
    // Se algo falhar aqui, o erro sobe e o navegador tenta o sync de novo mais tarde.
    console.log('[Servidor simulado] Tarefa recebida:', tarefa);
    await removerDaFila(tarefa.id);
    enviadas.push(tarefa.id);
  }

  console.log('[SW] Sync concluído.');
  await avisarPaginas({ type: 'TAREFAS_SINCRONIZADAS', ids: enviadas });
}

// O navegador dispara "sync" quando a rede está disponível
self.addEventListener('sync', (evento) => {
  if (evento.tag === TAG_SYNC) {
    console.log('[SW] Evento sync disparado: a rede voltou.');
    evento.waitUntil(sincronizarTarefas());
  }
});

// Mensagens vindas da página
self.addEventListener('message', (evento) => {
  const msg = evento.data || {};

  if (msg.type === 'GUARDAR_TAREFA') {
    evento.waitUntil(
      (async () => {
        await guardarNaFila(msg.tarefa);
        console.log('[SW] Tarefa guardada na fila:', msg.tarefa.texto);

        if ('sync' in self.registration) {
          await self.registration.sync.register(TAG_SYNC);
          console.log('[SW] Sync registrado. Será executado quando houver rede.');
        } else if (self.navigator.onLine) {
          await sincronizarTarefas(); // navegador sem Background Sync
        }
      })()
    );
  }

  if (msg.type === 'SINCRONIZAR_AGORA') {
    evento.waitUntil(sincronizarTarefas());
  }

  if (msg.type === 'SOLICITAR_FILA') {
    evento.waitUntil(
      listarFila().then((fila) => avisarPaginas({ type: 'FILA_ATUAL', ids: fila.map((t) => t.id) }))
    );
  }
});

// ---------- Clique na notificação: abre/foca o app ----------
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if ('focus' in janela) return janela.focus();
      }
      return self.clients.openWindow('./');
    })
  );
});
