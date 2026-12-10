// ============================================================
// Agenda Offline - lógica da página
// ============================================================

const CHAVE_STORAGE = 'agenda-offline:tarefas';

const form = document.getElementById('form-tarefa');
const campoTexto = document.getElementById('texto-tarefa');
const listaEl = document.getElementById('lista-tarefas');
const vazioEl = document.getElementById('vazio');
const statusRedeEl = document.getElementById('status-rede');
const mensagemEl = document.getElementById('mensagem');

let tarefas = carregarTarefas();

// ---------- Armazenamento local (lista exibida na tela) ----------
function carregarTarefas() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_STORAGE)) || [];
  } catch (erro) {
    return [];
  }
}

function salvarTarefasLocal() {
  localStorage.setItem(CHAVE_STORAGE, JSON.stringify(tarefas));
}

// ---------- Interface ----------
function mostrarMensagem(texto) {
  mensagemEl.textContent = texto;
}

function formatarData(iso) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function renderizar() {
  listaEl.innerHTML = '';
  vazioEl.hidden = tarefas.length > 0;

  tarefas.forEach((tarefa) => {
    const item = document.createElement('li');
    item.className = 'tarefa';

    const texto = document.createElement('span');
    texto.className = 'tarefa-texto';
    texto.textContent = tarefa.texto; // textContent evita injeção de HTML

    const meta = document.createElement('div');
    meta.className = 'tarefa-meta';
    const data = document.createElement('span');
    data.textContent = formatarData(tarefa.criadaEm);
    const selo = document.createElement('span');
    selo.className = 'selo ' + (tarefa.sincronizada ? 'ok' : 'pendente');
    selo.textContent = tarefa.sincronizada ? '✔ Sincronizada' : '⏳ Aguardando sincronização';
    meta.append(data, selo);

    const acoes = document.createElement('div');
    acoes.className = 'tarefa-acoes';

    const btnLembrar = document.createElement('button');
    btnLembrar.type = 'button';
    btnLembrar.className = 'btn btn-lembrar';
    btnLembrar.textContent = '🔔 Lembrar mais tarde';
    btnLembrar.addEventListener('click', () => lembrarMaisTarde(tarefa));

    const btnExcluir = document.createElement('button');
    btnExcluir.type = 'button';
    btnExcluir.className = 'btn btn-excluir';
    btnExcluir.textContent = 'Excluir';
    btnExcluir.addEventListener('click', () => excluirTarefa(tarefa.id));

    acoes.append(btnLembrar, btnExcluir);
    item.append(texto, meta, acoes);
    listaEl.appendChild(item);
  });
}

function excluirTarefa(id) {
  tarefas = tarefas.filter((t) => t.id !== id);
  salvarTarefasLocal();
  renderizar();
}

// ---------- Salvar tarefa ----------
form.addEventListener('submit', async (evento) => {
  evento.preventDefault();

  const texto = campoTexto.value.trim();
  if (!texto) return;

  const tarefa = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    texto,
    criadaEm: new Date().toISOString(),
    sincronizada: false,
  };

  tarefas.unshift(tarefa);
  salvarTarefasLocal();
  renderizar();
  form.reset();
  campoTexto.focus();

  mostrarMensagem(
    navigator.onLine
      ? 'Tarefa salva!'
      : 'Tarefa salva! Você está offline: ela será enviada quando a rede voltar.'
  );

  await enviarParaFilaDoSW(tarefa);
});

// ---------- Background Sync: entrega a tarefa ao Service Worker ----------
// O SW guarda a tarefa numa fila (IndexedDB) e registra o evento "sync".
async function enviarParaFilaDoSW(tarefa) {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registro = await navigator.serviceWorker.ready;
    registro.active.postMessage({ type: 'GUARDAR_TAREFA', tarefa });
  } catch (erro) {
    console.error('[App] Não foi possível enviar a tarefa ao Service Worker:', erro);
  }
}

// Respostas do Service Worker (tarefas sincronizadas / fila atual)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (evento) => {
    const msg = evento.data || {};

    if (msg.type === 'TAREFAS_SINCRONIZADAS') {
      tarefas.forEach((t) => {
        if (msg.ids.includes(t.id)) t.sincronizada = true;
      });
      salvarTarefasLocal();
      renderizar();
      mostrarMensagem('Tarefas sincronizadas com o servidor (simulado).');
    }

    if (msg.type === 'FILA_ATUAL') {
      // Tudo o que não está mais na fila já foi enviado enquanto a página estava fechada.
      tarefas.forEach((t) => {
        if (!msg.ids.includes(t.id)) t.sincronizada = true;
      });
      salvarTarefasLocal();
      renderizar();
    }
  });

  navigator.serviceWorker.ready.then((registro) => {
    registro.active.postMessage({ type: 'SOLICITAR_FILA' });
  });
}

// Plano B para navegadores sem Background Sync (ex.: Firefox, Safari):
// quando a rede volta, pede ao SW para enviar a fila.
if ('serviceWorker' in navigator && !('SyncManager' in window)) {
  window.addEventListener('online', async () => {
    const registro = await navigator.serviceWorker.ready;
    registro.active.postMessage({ type: 'SINCRONIZAR_AGORA' });
  });
}

// ---------- Notificação local ("Lembrar mais tarde") ----------
async function lembrarMaisTarde(tarefa) {
  if (!('Notification' in window)) {
    mostrarMensagem('Este navegador não suporta notificações.');
    return;
  }

  let permissao = Notification.permission;
  if (permissao === 'default') {
    permissao = await Notification.requestPermission();
  }
  if (permissao !== 'granted') {
    mostrarMensagem('Permita as notificações no navegador para receber lembretes.');
    return;
  }

  const titulo = '⏰ Lembrete da Agenda';
  const opcoes = {
    body: tarefa.texto,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: 'lembrete-' + tarefa.id,
    vibrate: [200, 100, 200],
  };

  // showNotification (via SW) funciona também no celular; new Notification é o plano B.
  const registro = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
  if (registro) {
    registro.showNotification(titulo, opcoes);
  } else {
    new Notification(titulo, opcoes);
  }
  mostrarMensagem('Lembrete exibido!');
}

// ---------- Indicador de rede ----------
function atualizarStatusRede() {
  const online = navigator.onLine;
  statusRedeEl.textContent = online ? '● Online' : '● Offline';
  statusRedeEl.classList.toggle('offline', !online);
}
window.addEventListener('online', atualizarStatusRede);
window.addEventListener('offline', atualizarStatusRede);

// ---------- Início ----------
atualizarStatusRede();
renderizar();
