# Ambientes do sistema

## Produção

- Branch: `main`
- Endereço: `https://gestao.sonhoemcamadas3d.com.br/`
- Recebe somente versões aprovadas pelo responsável do produto.

## Desenvolvimento

- Branch: `develop`
- Endereço: `https://gestao.sonhoemcamadas3d.com.br/desenvolvimento/`
- Recebe automaticamente as alterações em desenvolvimento para testes no computador e no celular.

## Processo de atualização

1. Criar e alterar funcionalidades na branch `develop`.
2. Publicar automaticamente no endereço de desenvolvimento.
3. Realizar os testes e apresentar a versão para aprovação.
4. Aguardar a aprovação explícita do responsável do produto.
5. Incorporar a versão aprovada na branch `main`.
6. Conferir a publicação em produção.

## Dados

Enquanto os dois ambientes utilizarem o mesmo projeto Supabase, testes que gravam dados devem usar registros identificados para teste ou estruturas isoladas. Funcionalidades novas que alterem o banco devem ser preparadas e validadas no ambiente de desenvolvimento antes da migração para produção.

## Recuperação de senha

No painel do Supabase do projeto `rxvrcvibouvfmvucsehx`, confira se o **Site URL** é o endereço de produção. Em **Authentication → URL Configuration**, confira as duas URLs de redirecionamento abaixo. Preserve as demais entradas utilizadas por outros fluxos.

- Produção: `https://gestao.sonhoemcamadas3d.com.br/recuperar-senha`
- Desenvolvimento: `https://gestao.sonhoemcamadas3d.com.br/desenvolvimento/recuperar-senha`

Em **Authentication → Email**, confira o SMTP personalizado e o modelo **Reset Password**. O link do modelo deve usar `{{ .ConfirmationURL }}`, que valida o link e encaminha para a rota solicitada. O SMTP padrão do Supabase limita o envio a e-mails autorizados da equipe. [Configuração de SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

Use uma conta exclusiva de teste para conferir o recebimento do e-mail, a abertura do link em outro navegador, a rejeição de um link reutilizado, a divergência entre as senhas, o login com a nova senha e a troca de senha no perfil. Faça a conferência em desenvolvimento antes da aprovação para produção.
