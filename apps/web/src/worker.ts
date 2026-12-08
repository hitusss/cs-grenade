import start from "@tanstack/react-start/server-entry";

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

interface WebBindings {
  SERVER: Fetcher;
}

export default {
  fetch(request: Request, env: WebBindings) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) return env.SERVER.fetch(request);
    return start.fetch(request);
  },
};
