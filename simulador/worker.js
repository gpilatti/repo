// Ponto de entrada para Cloudflare Workers: serve public/ e encaminha a API para as mesmas funções do Pages.
import { onRequestPost as claude } from "./functions/api/claude.js";
import { route as room } from "./functions/api/room.js";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/claude") return request.method === "POST" ? claude({ request, env }) : new Response(null, { status: 405 });
    if (pathname === "/api/room") return room(request, env);
    return env.ASSETS.fetch(request);
  },
};
