// Botão voltar do celular: fecha o que está por cima (janela, chat, folha, menu) antes de trocar de tela.
// Cada camada aberta ganha uma entrada no histórico; fechar pelo X tira essa entrada sem mexer na tela
const pilha = [];
let ignorar = 0, calado = false;

export function abrirCamada(chave, fechar) {
  if (pilha.some(c => c.chave === chave)) return;
  pilha.push({ chave, fechar });
  history.pushState({ camada: pilha.length }, '');
}

export function fecharCamada(chave) {
  const i = pilha.findIndex(c => c.chave === chave);
  if (i < 0) return;
  // só a de cima sai do histórico; as de baixo saem quando forem fechadas também
  const tirar = pilha.length - i;
  pilha.splice(i, tirar);
  if (calado) return;
  ignorar += tirar;
  history.go(-tirar);
}

// fecha sem voltar no histórico: usado quando a própria troca de tela é que fecha as camadas
export function semHistorico(fn) {
  calado = true;
  try { fn(); } finally { calado = false; }
}

addEventListener('popstate', () => {
  if (ignorar > 0) { ignorar--; return; }
  const c = pilha.pop();
  if (c) c.fechar();
});

// toda janela (dialog) do app entra na pilha sozinha
const abrir = HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal = function () {
  abrir.call(this);
  abrirCamada(this, () => { if (this.open) this.close(); });
};
document.addEventListener('close', e => { if (e.target instanceof HTMLDialogElement) fecharCamada(e.target); }, true);
