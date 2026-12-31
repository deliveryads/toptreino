/**
 * Toptreino 10: banco de dados na planilha do Google. Versão 1.
 * Cole este arquivo inteiro no editor (Extensões > Apps Script, dentro da planilha) e siga docs/instalar.md.
 * A linha abaixo limita o acesso do script a esta planilha: ele não enxerga o resto do Drive.
 * @OnlyCurrentDoc
 */

/*
 * Propriedades do script (Configurações do projeto > Propriedades do script):
 *   GOOGLE_CLIENT_ID   obrigatória. ID do cliente OAuth (Web) usado no botão de login.
 *   ACESSO             "lista" (padrão) ou "aberto". Aberto: qualquer conta Google pode entrar.
 *   EMAILS_PERMITIDOS  no modo lista, os e-mails liberados, separados por vírgula.
 *   MAX_USUARIOS       limite de contas. Padrão: 100.
 *   REV                automática. Não mexa.
 */
const VERSAO = 1;
const DIAS_SESSAO = 60;
const MAX_SESSOES = 5;
const LIMITES = { mudancas: 200, texto: 45000, registros: 5000, conta: 5000000, pagina: 200, paginaTexto: 3000000 };
/** Tentativas de login por e-mail a cada 10 minutos e de todos por hora. O Google aceita 20 mil consultas por dia. */
const LOGINS = { email: 10, total: 600 };
const TABELAS = ['treinos', 'sessoes', 'ajustes'];
const ABAS = {
  Usuarios: ['id_google', 'email', 'nome', 'data_cadastro', 'ultimo_acesso', 'status', 'sessoes'],
  Registros: ['id_usuario', 'tabela', 'id', 'rev', 'apagado', 'tamanho', 'dados']
};

/* ---------- instalação: execute pelo editor ---------- */

/** Cria as abas que faltam e confere a configuração. Pode repetir: não apaga nada. */
function instalar() {
  PROPS = null;
  const p = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(ABAS).forEach(nome => {
    let s = p.getSheetByName(nome);
    if (!s) s = p.insertSheet(nome);
    const colunas = ABAS[nome];
    const atual = s.getLastRow() ? s.getRange(1, 1, 1, colunas.length).getValues()[0].map(String) : [];
    if (atual.some(c => c) && atual.join() !== colunas.join()) throw new Error('A aba ' + nome + ' tem outras colunas. Nada foi mudado.');
    s.getRange(1, 1, 1, colunas.length).setValues([colunas]);
    s.setFrozenRows(1);
  });
  console.log('Abas prontas: ' + Object.keys(ABAS).join(' e ') + '.');
  console.log(prop('GOOGLE_CLIENT_ID') ? 'Login do Google: configurado.' : 'FALTA a propriedade GOOGLE_CLIENT_ID.');
  if (acessoAberto()) console.log('Acesso: ABERTO a qualquer conta Google, até ' + maxUsuarios() + ' contas.');
  else console.log('Acesso: só ' + emailsPermitidos().length + ' e-mail(s) da lista.' + (emailsPermitidos().length ? '' : ' FALTA a propriedade EMAILS_PERMITIDOS.'));
}

/* ---------- entrada ---------- */

/** Só para conferir se está no ar. Não mostra dado nenhum. */
function doGet() {
  return responder({ ok: true, app: 'toptreino-10', versao: VERSAO });
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  PROPS = null;
  try {
    const acao = Object.prototype.hasOwnProperty.call(ACOES, p.acao) ? ACOES[p.acao] : null;
    if (!acao) falhar('acao', 'Pedido desconhecido. Atualize o app.');
    return responder(Object.assign({ ok: true, versao: VERSAO }, comTrava(p, acao)));
  } catch (erro) {
    if (erro.codigo) return responder({ ok: false, codigo: erro.codigo, texto: erro.message });
    // O motivo verdadeiro fica no registro de execuções, e não vai para quem chamou.
    console.error(erro);
    return responder({ ok: false, codigo: 'interno', texto: 'O banco de dados falhou. Tente de novo em instantes.' });
  }
}

const SESSAO_VENCIDA = 'Sua entrada venceu. Entre com o Google de novo.';
const ACOES = { login: login, sincronizar: sincronizar, sair: sair, apagarConta: apagarConta };

/** Uma mudança por vez: sem isso, duas pessoas gravando juntas poderiam usar a mesma linha. */
function comTrava(p, acao) {
  // A conferência no Google é lenta e não toca na planilha, então fica fora da trava.
  // Sessão com outro formato nem chega à planilha.
  if (acao !== login && !/^[0-9a-f]{64}$/.test(p.sessao || '')) falhar('sessao', SESSAO_VENCIDA);
  const extra = acao === login ? conferirGoogle(p.credencial) : null;
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(20000)) falhar('ocupado', 'O banco de dados está ocupado. Tente de novo em instantes.');
  try {
    const r = acao(p, extra);
    SpreadsheetApp.flush();
    return r;
  } finally {
    trava.releaseLock();
  }
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function falhar(codigo, texto) {
  const erro = new Error(texto);
  erro.codigo = codigo;
  throw erro;
}

/* ---------- configuração ---------- */

/** Lidas uma vez por pedido, porque a leitura também tem cota. */
let PROPS = null;
function prop(nome) {
  PROPS = PROPS || PropertiesService.getScriptProperties().getProperties();
  return String(PROPS[nome] || '').trim();
}
function acessoAberto() { return prop('ACESSO').toLowerCase() === 'aberto'; }
function maxUsuarios() { return Number(prop('MAX_USUARIOS')) || 100; }
function emailsPermitidos() { return prop('EMAILS_PERMITIDOS').toLowerCase().split(/[\s,;]+/).filter(Boolean); }
function liberado(email) { return acessoAberto() || emailsPermitidos().indexOf(String(email).toLowerCase()) >= 0; }

/* ---------- planilha ---------- */

function aba(nome) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!s) throw new Error('Falta a aba ' + nome + '. Execute instalar().');
  return s;
}

/** Linhas de dados, só com as primeiras `colunas`. A linha i da lista é a linha i + 2 da planilha. */
function lerLinhas(s, colunas) {
  const n = s.getLastRow() - 1;
  return n > 0 ? s.getRange(2, 1, n, colunas).getValues() : [];
}

/** Grava como texto, para a planilha não transformar id em número nem conteúdo em fórmula. */
function gravarLinhas(s, primeira, linhas) {
  if (!linhas.length) return;
  const falta = primeira + linhas.length - s.getMaxRows();
  if (falta > 0) s.insertRowsAfter(s.getMaxRows(), falta + 200);
  const faixa = s.getRange(primeira, 1, linhas.length, linhas[0].length);
  faixa.setNumberFormat('@');
  faixa.setValues(linhas.map(l => l.map(String)));
}

/** Texto que vem de fora e fica visível na planilha: sem começo de fórmula. */
function semFormula(texto) { return String(texto || '').replace(/^[\s=+\-@']+/, '').slice(0, 200); }

/* ---------- contas ---------- */

function usuarios() {
  return lerLinhas(aba('Usuarios'), ABAS.Usuarios.length).map((l, i) => {
    const u = { linha: i + 2 };
    ABAS.Usuarios.forEach((c, j) => { u[c] = String(l[j]); });
    return u;
  });
}
function gravarUsuario(u) { gravarLinhas(aba('Usuarios'), u.linha, [ABAS.Usuarios.map(c => u[c])]); }

function resumo(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto), Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}
/** "resumo@validade;resumo@validade". A sessão em si nunca fica na planilha. */
function lerSessoes(texto) {
  return String(texto || '').split(';').filter(Boolean).map(x => ({ r: x.split('@')[0], ate: Number(x.split('@')[1]) || 0 })).filter(s => s.ate > Date.now());
}
function textoSessoes(lista) { return lista.map(s => s.r + '@' + s.ate).join(';'); }

/** Muda quando a conta é apagada e criada de novo, para o app não achar que os treinos ainda estão lá. */
function idDaConta(u) { return resumo(u.id_google + '|' + u.data_cadastro).slice(0, 24); }

function conferirGoogle(credencial) {
  const cliente = prop('GOOGLE_CLIENT_ID');
  if (!cliente) falhar('config', 'O login ainda não foi configurado.');
  const partes = String(credencial || '').split('.');
  let previa = {};
  try {
    const meio = partes[1] + '==='.slice((partes[1].length + 3) % 4);
    previa = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(meio)).getDataAsString());
  } catch (e) { /* recusado abaixo */ }
  // Descarta o que é claramente inválido antes de gastar a cota de chamadas.
  if (partes.length !== 3 || previa.aud !== cliente) falhar('login', 'Login do Google inválido. Entre de novo.');
  if (muitas('login:' + resumo(String(previa.email).toLowerCase()).slice(0, 32), LOGINS.email, 600) || muitas('logins', LOGINS.total, 3600)) falhar('ocupado', 'Muitas tentativas de entrar. Espere alguns minutos.');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credencial), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) falhar('login', 'Login do Google inválido ou vencido. Entre de novo.');
  const d = JSON.parse(r.getContentText());
  const certo = d.aud === cliente && ['accounts.google.com', 'https://accounts.google.com'].indexOf(d.iss) >= 0 &&
    Number(d.exp) * 1000 > Date.now() && String(d.email_verified) === 'true' && /^\d+$/.test(d.sub) && d.email;
  if (!certo) falhar('login', 'Login do Google inválido ou vencido. Entre de novo.');
  // Fora do Gmail e das contas de empresa, o Google não garante que o e-mail ainda é da mesma pessoa.
  if (!acessoAberto() && !/@gmail\.com$/i.test(d.email) && !d.hd) falhar('acesso', 'Entre com uma conta do Gmail ou da empresa.');
  return { sub: String(d.sub), email: String(d.email).toLowerCase(), nome: semFormula(d.name) };
}

function muitas(chave, limite, segundos) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(chave)) || 0;
  if (n >= limite) return true;
  cache.put(chave, String(n + 1), segundos);
  return false;
}

function login(p, google) {
  if (!liberado(google.email)) falhar('acesso', 'O acesso ainda não foi liberado para ' + google.email + '.');
  const agora = new Date().toISOString();
  const todos = usuarios();
  let u = todos.find(x => x.id_google === google.sub);
  if (u && u.status !== 'ativo') falhar('acesso', 'O acesso de ' + google.email + ' está bloqueado.');
  if (!u) {
    if (todos.length >= maxUsuarios()) falhar('acesso', 'O limite de contas foi atingido.');
    u = { linha: todos.length + 2, id_google: google.sub, data_cadastro: agora, status: 'ativo', sessoes: '' };
  }
  const sessao = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const sessoes = lerSessoes(u.sessoes).concat([{ r: resumo(sessao), ate: Date.now() + DIAS_SESSAO * 864e5 }]).slice(-MAX_SESSOES);
  Object.assign(u, { email: semFormula(google.email), nome: google.nome, ultimo_acesso: agora, sessoes: textoSessoes(sessoes) });
  gravarUsuario(u);
  return { sessao: sessao, conta: idDaConta(u), email: google.email, nome: google.nome };
}

function dono(p, mesmoBloqueado) {
  const r = p.sessao ? resumo(p.sessao) : '';
  const u = r && usuarios().find(x => lerSessoes(x.sessoes).some(s => s.r === r));
  if (!u) falhar('sessao', SESSAO_VENCIDA);
  if (!mesmoBloqueado && (u.status !== 'ativo' || !liberado(u.email))) falhar('acesso', 'O acesso de ' + u.email + ' não está liberado.');
  return u;
}

/** Com `todos`, encerra a entrada em todos os aparelhos. */
function sair(p) {
  const r = resumo(p.sessao || '');
  const u = usuarios().find(x => lerSessoes(x.sessoes).some(s => s.r === r));
  if (u) {
    u.sessoes = textoSessoes(lerSessoes(u.sessoes).filter(s => p.todos !== '1' && s.r !== r));
    gravarUsuario(u);
  }
  return {};
}

/** Apaga a pessoa e tudo o que ela gravou. O histórico de versões da planilha ainda guarda por um tempo. */
function apagarConta(p) {
  const u = dono(p, true);
  // Guarda a numeração antes: sem as linhas, ela poderia voltar atrás e esconder mudanças das outras pessoas.
  const s = aba('Registros');
  const linhas = lerLinhas(s, 4);
  guardarRev(ultimaRev(linhas));
  for (let fim = linhas.length - 1; fim >= 0; fim--) {
    if (String(linhas[fim][0]) !== u.id_google) continue;
    let ini = fim;
    while (ini > 0 && String(linhas[ini - 1][0]) === u.id_google) ini--;
    apagarLinhas(s, ini + 2, fim - ini + 1);
    fim = ini;
  }
  if (u.status === 'ativo') apagarLinhas(aba('Usuarios'), u.linha, 1);
  // De quem está bloqueado fica só o número da conta, senão bastaria apagar para entrar de novo.
  else gravarUsuario({ linha: u.linha, id_google: u.id_google, email: '', nome: '', data_cadastro: '', ultimo_acesso: '', status: u.status, sessoes: '' });
  return {};
}
/** A planilha não deixa apagar todas as linhas abaixo do cabeçalho. */
function apagarLinhas(s, primeira, quantas) {
  if (s.getMaxRows() <= quantas + 1) s.insertRowsAfter(s.getMaxRows(), 1);
  s.deleteRows(primeira, quantas);
}

/* ---------- treinos ---------- */

function ultimaRev(linhas) { return linhas.reduce((m, l) => Math.max(m, Number(l[3]) || 0), Number(prop('REV')) || 0); }
function guardarRev(rev) { if (PROPS) PROPS.REV = String(rev); PropertiesService.getScriptProperties().setProperty('REV', String(rev)); }

/**
 * Recebe o que mudou no aparelho e devolve o que mudou na conta desde `desde`.
 * `mudancas`: [{ tabela, id, dados }], com `dados` em texto JSON ou nulo para apagar.
 * Cada gravação ganha um número crescente, `rev`. Para o mesmo registro, vale a última que chegou.
 */
function sincronizar(p) {
  const u = dono(p);
  const desde = Number(p.desde) || 0;
  let mudancas;
  try { mudancas = JSON.parse(p.mudancas || '[]'); } catch (e) { mudancas = null; }
  if (!Array.isArray(mudancas) || mudancas.length > LIMITES.mudancas) falhar('pedido', 'O app mandou um pedido inválido. Atualize o app.');

  const s = aba('Registros');
  const linhas = lerLinhas(s, 6);
  const minhas = new Map();
  linhas.forEach((l, i) => { if (String(l[0]) === u.id_google) minhas.set(l[1] + '/' + l[2], { linha: i + 2, tabela: String(l[1]), id: String(l[2]), rev: Number(l[3]), apagado: String(l[4]) === '1', tamanho: Number(l[5]) || 0 }); });

  let rev = ultimaRev(linhas), total = 0;
  minhas.forEach(r => { total += r.tamanho; });
  const recusados = [], novas = [], enviadas = new Set();
  mudancas.forEach(m => {
    const motivo = problema(m);
    if (motivo) return recusados.push({ tabela: String(m && m.tabela), id: String(m && m.id), motivo: motivo });
    const chave = m.tabela + '/' + m.id;
    const antes = minhas.get(chave);
    if (m.dados === null && !antes) return;
    if (!antes && minhas.size >= LIMITES.registros) return recusados.push({ tabela: m.tabela, id: m.id, motivo: 'A conta chegou ao limite de ' + LIMITES.registros + ' registros.' });
    const tamanho = m.dados === null ? 0 : m.dados.length;
    const cresce = tamanho - (antes ? antes.tamanho : 0);
    if (cresce > 0 && total + cresce > LIMITES.conta) return recusados.push({ tabela: m.tabela, id: m.id, motivo: 'A conta chegou ao limite de espaço.' });
    total += cresce;
    rev++;
    const linha = [u.id_google, m.tabela, m.id, rev, m.dados === null ? '1' : '', tamanho, m.dados === null ? '' : m.dados];
    enviadas.add(chave);
    if (!antes) {
      minhas.set(chave, { linha: 0, nova: novas.length, tabela: m.tabela, id: m.id, rev: rev, apagado: m.dados === null, tamanho: tamanho });
      novas.push(linha);
    } else {
      if (antes.linha) gravarLinhas(s, antes.linha, [linha]);
      else novas[antes.nova] = linha;
      Object.assign(antes, { rev: rev, apagado: m.dados === null, tamanho: tamanho });
    }
  });
  gravarLinhas(s, linhas.length + 2, novas);
  if (enviadas.size) guardarRev(rev);

  const mudou = Array.from(minhas.values()).filter(r => r.rev > desde && !enviadas.has(r.tabela + '/' + r.id)).sort((a, b) => a.rev - b.rev);
  const pagina = mudou.slice(0, LIMITES.pagina);
  const textos = lerDados(s, pagina.filter(r => !r.apagado).map(r => r.linha));
  let tamanho = 0, cabem = 0;
  while (cabem < pagina.length && tamanho < LIMITES.paginaTexto) tamanho += (textos.get(pagina[cabem++].linha) || '').length;
  const mais = cabem < mudou.length;
  renovar(u, p.sessao);
  return {
    // Com mais páginas, só avança até a última entregue.
    rev: mais ? pagina[cabem - 1].rev : rev,
    mais: mais,
    recusados: recusados,
    registros: pagina.slice(0, cabem).map(r => ({ tabela: r.tabela, id: r.id, dados: r.apagado ? null : textos.get(r.linha) }))
  };
}

function problema(m) {
  if (!m || TABELAS.indexOf(m.tabela) < 0 || typeof m.id !== 'string' || !/^[A-Za-z0-9_~-]{1,400}$/.test(m.id)) return 'Registro com identificação inválida.';
  if (m.dados === null) return '';
  if (typeof m.dados !== 'string') return 'Registro em formato inválido.';
  if (m.dados.length > LIMITES.texto) return 'Registro grande demais para o banco de dados.';
  try { const o = JSON.parse(m.dados); if (o && typeof o === 'object' && !Array.isArray(o)) return ''; } catch (e) { /* cai abaixo */ }
  return 'Registro em formato inválido.';
}

/** Lê o conteúdo das linhas pedidas com poucas chamadas, porque cada uma demora. */
function lerDados(s, linhas) {
  const textos = new Map();
  if (!linhas.length) return textos;
  const ordem = linhas.slice().sort((a, b) => a - b), blocos = [];
  ordem.forEach(l => {
    const b = blocos[blocos.length - 1];
    // Um vão pequeno sai mais barato lido junto do que em outra chamada.
    if (b && l - b[1] <= 50) b[1] = l; else blocos.push([l, l]);
  });
  const pedidas = new Set(linhas);
  blocos.forEach(b => s.getRange(b[0], 7, b[1] - b[0] + 1, 1).getValues().forEach((v, i) => { if (pedidas.has(b[0] + i)) textos.set(b[0] + i, String(v[0])); }));
  return textos;
}

/** Quem usa o app não precisa entrar de novo: a validade anda quando passa da metade. */
function renovar(u, sessao) {
  const r = resumo(sessao), lista = lerSessoes(u.sessoes), s = lista.find(x => x.r === r);
  if (!s || s.ate - Date.now() > DIAS_SESSAO * 864e5 / 2) return;
  s.ate = Date.now() + DIAS_SESSAO * 864e5;
  u.sessoes = textoSessoes(lista);
  u.ultimo_acesso = new Date().toISOString();
  gravarUsuario(u);
}
