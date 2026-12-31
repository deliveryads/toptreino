# Colocar o Toptreino 10 no ar

**Ainda não siga: correções de segurança em andamento.**

Faça no computador, na ordem. Tudo é gratuito e não pede cartão. O app funciona sem isto, mas os treinos ficam só no aparelho.

## 1. Banco de dados

1. Abra a planilha **Toptreino 10 - Banco de dados**, no Google Drive. Se preferir, use uma planilha nova e vazia.
2. Vá em **Extensões › Apps Script**.
3. Apague o que estiver em `Código.gs`, cole todo o conteúdo de [`apps-script/Codigo.gs`](../apps-script/Codigo.gs) e salve (Ctrl+S).

## 2. Botão de entrar com o Google

1. Abra <https://console.cloud.google.com/auth/overview> com a mesma conta e crie um projeto chamado **Toptreino 10**.
2. Preencha a tela de login: nome do app, e-mail de suporte (as pessoas veem esse e-mail) e público **Externo**.
3. Em **Branding**, informe a página inicial `https://deliveryads.github.io/toptreino/` e a de privacidade `https://deliveryads.github.io/toptreino/privacidade.html`. Não envie logotipo: ele exige revisão do Google.
4. Em **Público-alvo**, clique em **Publicar app**. Não peça permissões extras: o app usa só nome e e-mail.
5. Em **Clientes › Criar cliente**, escolha **Aplicativo da Web**. Em **Origens JavaScript autorizadas**, ponha `https://deliveryads.github.io`, sem barra no fim.
6. Copie o **ID do cliente**, que termina em `.apps.googleusercontent.com`. A chave secreta não é usada.

## 3. Configurar e publicar o script

1. No Apps Script, abra a engrenagem (**Configurações do projeto**) e, em **Propriedades do script**, crie:

   | Propriedade | Valor |
   |---|---|
   | `GOOGLE_CLIENT_ID` | o ID do passo 2 |
   | `EMAILS_PERMITIDOS` | os e-mails que podem entrar, separados por vírgula |

   Para deixar qualquer conta Google entrar, crie também `ACESSO` com o valor `aberto`. O limite é de 100 contas e muda na propriedade `MAX_USUARIOS`.
2. No editor, escolha a função **instalar** e clique em **Executar**. O Google mostra "não verificou este app", porque o script é seu: **Avançado › Acessar › Permitir**.
3. O registro deve mostrar as duas abas prontas e nenhum "FALTA".
4. Clique em **Implantar › Nova implantação › App da Web**. Em **Executar como**, escolha **Eu**. Em **Quem pode acessar**, **Qualquer pessoa**.
5. Copie o endereço que termina em `/exec` e abra-o no navegador. Deve aparecer `{"ok":true,"app":"toptreino-10","versao":1}`.

"Qualquer pessoa" só permite que o app chame o endereço. Sem o login, ele não mostra nem grava nada.

## 4. Ligar o app

No repositório [deliveryads/toptreino](https://github.com/deliveryads/toptreino), abra `nuvem.json`, clique no lápis e preencha:

```json
{
  "endereco": "https://script.google.com/macros/s/.../exec",
  "clienteGoogle": "....apps.googleusercontent.com"
}
```

Antes de salvar, em <https://github.com/settings/emails>, ligue **Keep my email addresses private**. Senão, seu e-mail fica visível no histórico quando o repositório for público.

Os dois valores são públicos por natureza. Nunca ponha aqui a chave secreta do cliente.

## 5. Publicar

1. No repositório `toptreino`, em **Settings › General › Danger Zone**, mude a visibilidade para **Public**. O GitHub Pages gratuito exige isso. O código-fonte continua no repositório privado `toptreino-10`.
2. Em **Settings › Pages**, escolha **Deploy from a branch**, `main` e `/ (root)`.
3. Abra `https://deliveryads.github.io/toptreino/`, vá em Histórico, na engrenagem, e entre com o Google.
4. Registre uma série e confira se aparece uma linha na aba **Registros**.
5. No iPhone, abra pelo Safari e use **Compartilhar › Adicionar à Tela de Início**. Teste o login também pelo ícone.

Os treinos da versão de teste não passam sozinhos. Nela, exporte o backup; no app novo, em Ajustes, toque em Restaurar.

## Depois

- **Liberar ou retirar uma pessoa:** mude `EMAILS_PERMITIDOS` ou escreva `bloqueado` na coluna `status` da aba Usuarios. Vale na hora.
- **Versão nova do script:** cole o código, salve e use **Implantar › Gerenciar implantações › lápis › Nova versão**. Em "Nova implantação", o endereço mudaria.
- **Versão nova do app:** `npm run build` e `npm run publicar -- pasta-do-clone-de-toptreino`. O `nuvem.json` de lá é mantido.
- **Não edite a aba Registros à mão.** O app só busca o que ganhou número novo na coluna `rev`.

## Limites

- Cada registro aceita 45 mil caracteres, muito acima de um treino comum. Cada conta guarda até 5.000 registros, com os apagados, e 5 milhões de caracteres.
- As gravações entram uma por vez, e o Google limita cada conta a 30 execuções ao mesmo tempo. Serve para dezenas de pessoas. Para centenas usando juntas, será preciso outro banco.
- Se dois aparelhos mudarem o mesmo registro, vale a última mudança que chegar.
- Todos os apps em `deliveryads.github.io` dividem o armazenamento do navegador, inclusive a entrada na conta. Só publique ali apps de confiança. Um endereço próprio evita isso.
