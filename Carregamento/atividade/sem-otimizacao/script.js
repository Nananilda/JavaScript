// script.js: usado pelas duas páginas e pelas duas versões do site

// 1) Botão "Tema": alterna entre claro e escuro
const botaoTema = document.getElementById('botao-tema');
if (botaoTema) {
  botaoTema.addEventListener('click', () => document.body.classList.toggle('escuro'));
}

// 2) Medidas de carregamento: mostradas no rodapé e no Console
function nomeCurto(url) {
  const u = new URL(url);
  return u.host === location.host ? u.pathname.split('/').pop() || u.pathname : u.host;
}

function mostrarMetricas() {
  const nav = performance.getEntriesByType('navigation')[0];
  const recursos = performance.getEntriesByType('resource');
  if (!nav) return;

  const dcl = Math.round(nav.domContentLoadedEventEnd);
  const load = Math.round(nav.loadEventEnd);

  // Quando a fonte Roboto (arquivo .woff2) começou e terminou de baixar
  const roboto = recursos.find((r) => r.name.includes('roboto-latin-400'));
  const fonte = roboto
    ? `${Math.round(roboto.startTime)} → ${Math.round(roboto.responseEnd)} ms`
    : 'não carregada';

  const alvo = document.getElementById('metricas');
  if (alvo) {
    alvo.textContent = `DOMContentLoaded: ${dcl} ms · Load: ${load} ms · Roboto (início → fim): ${fonte}`;
  }

  // Lista de arquivos na ordem em que começaram a ser baixados
  console.log(`Arquivos carregados (${recursos.length}), em ordem de início:`);
  console.table(
    recursos
      .map((r) => ({
        arquivo: nomeCurto(r.name),
        tipo: r.initiatorType,
        inicio_ms: Math.round(r.startTime),
        fim_ms: Math.round(r.responseEnd),
      }))
      .sort((a, b) => a.inicio_ms - b.inicio_ms)
  );
  console.log(`DOMContentLoaded: ${dcl} ms | Load: ${load} ms`);
}

// setTimeout: o valor de loadEventEnd só fica disponível depois que os handlers do "load" terminam
window.addEventListener('load', () => setTimeout(mostrarMetricas, 0));
