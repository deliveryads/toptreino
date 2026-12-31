/* Modo offline. O build preenche os nomes entre `__` (veja offline/plugin.ts). */
const VERSAO = 'c9e6a5d13f20'
const ARQUIVOS = ["./","assets/Grafico-CS5ExuFa.js","assets/Visualizador3D-C1ASfPbV.js","assets/archivo-BiZWqQLQ.woff2","assets/figura-cahXbwQR.js","assets/index-DyGkvo1s.css","assets/index-quwtxI02.js","assets/talktofit-DAVhX8EV.js","licencas.txt","icones/192.png","icones/512.png","manifest.webmanifest","miniaturas/0.webp","miniaturas/1.webp","miniaturas/2.webp","miniaturas/3.webp","miniaturas/4.webp","miniaturas/5.webp","miniaturas/6.webp","miniaturas/7.webp","miniaturas/8.webp","miniaturas/9.webp","nuvem.json","privacidade.css","privacidade.html"]
const PREFIXO = 'toptreino-10:'
// O nome do arquivo já muda com o conteúdo. Sem `ignoreVary`, um servidor que manda `Vary: Origin` quebra o modo offline.
const BUSCA = { ignoreSearch: true, ignoreVary: true }
const CACHE_APP = `${PREFIXO}app-${VERSAO}`
const CACHE_3D = `${PREFIXO}3d-86ae1aad179e`

self.addEventListener('install', (evento) => {
  // `reload` evita guardar uma cópia velha do cache HTTP.
  evento.waitUntil(
    caches.open(CACHE_APP).then((cache) => cache.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) {
        if (nome.startsWith(PREFIXO) && nome !== CACHE_APP && nome !== CACHE_3D) await caches.delete(nome)
      }
      await self.clients.claim()
    })(),
  )
})

// A versão nova só assume quando a pessoa aceita, para não trocar arquivos no meio de um treino.
self.addEventListener('message', (evento) => {
  if (evento.data === 'atualizar') self.skipWaiting()
})

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  const url = new URL(request.url)
  const escopo = new URL(self.registration.scope)
  if (request.method !== 'GET' || url.origin !== escopo.origin || !url.pathname.startsWith(escopo.pathname)) return
  if (url.pathname.startsWith(`${escopo.pathname}3d/`)) evento.respondWith(responder3d(evento))
  else if (url.pathname === `${escopo.pathname}nuvem.json`) evento.respondWith(responderConfig(request))
  else evento.respondWith(responderApp(request))
})

/** O endereço do banco pode mudar sem versão nova do app: vale o da rede e, sem internet, o último visto. */
async function responderConfig(request) {
  const cache = await caches.open(CACHE_APP)
  try {
    const resposta = await fetch(request)
    if (resposta.ok) await cache.put(request, resposta.clone())
    return resposta
  } catch {
    return (await cache.match(request, BUSCA)) ?? Response.error()
  }
}

async function responderApp(request) {
  const cache = await caches.open(CACHE_APP)
  const guardado = (await cache.match(request, BUSCA)) ?? (request.mode === 'navigate' ? await cache.match('./', BUSCA) : undefined)
  return guardado ?? fetch(request)
}

/** O nome do cache muda quando algum arquivo 3D muda, então o guardado sempre vale. */
async function responder3d(evento) {
  const cache = await caches.open(CACHE_3D)
  const guardado = await cache.match(evento.request, BUSCA)
  if (guardado) return guardado
  const resposta = await fetch(evento.request)
  // Alguns servidores respondem à falta de um arquivo com a página inicial e status 200.
  const pagina = resposta.headers.get('content-type')?.includes('text/html')
  if (resposta.status === 200 && !pagina) {
    // Sem espaço no aparelho, o exercício ainda abre; só não fica guardado.
    evento.waitUntil(cache.put(evento.request, resposta.clone()).catch(() => {}))
  }
  return resposta
}
