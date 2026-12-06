// financas-pessoais-app.pages.dev: repassa cada pedido pro Worker financas-painel, com o login do Access junto
export default {
  fetch(req, env) {
    return env.APP.fetch(req);
  },
};
