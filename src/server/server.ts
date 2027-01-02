import { globSync } from "node:fs";
import express from "express";
import compression from "compression";
import {
  listenHost,
  port,
  projectRoot,
  appUrl,
  oauthUrl,
  hlsDir,
} from "./consts";
import {
  eventsPath,
  hlsPath,
  m3u8Path,
  playheadPath,
  previewPath,
  serverEventNames,
  controlEventName,
} from "../consts";
import { setHostPlayhead } from "./hostPlayhead";
import { guestRewrite } from "./guestRouting";
import { VideosDb } from "./db/VideosDb";
import { QueuesDb } from "./db/QueuesDb";
import { HttpStatusCode } from "axios";
import "./vizEventEmitter";

const app = express();
// Init
VideosDb.clearDownloading();

app.use(express.text());

// `npm run dev -- --requests` traces which host fetches the stream (e.g. an AirPlay receiver).
if (process.argv.includes("--requests")) {
  app.use((req, _res, next) => {
    if (
      req.path === m3u8Path ||
      req.path.startsWith(hlsPath) ||
      req.path.startsWith(previewPath)
    ) {
      console.log(
        `[request] ${req.ip} ${req.method} ${req.originalUrl} "${req.get(
          "user-agent"
        )}"`
      );
    }
    next();
  });
}

app.all("/_telefunc", async (req, res) => {
  const { originalUrl: url, method, body, headers } = req;
  const { serve } = await import("telefunc");
  const httpResponse = await serve({ url, method, body, headers });
  res
    .status(httpResponse.statusCode)
    .type(httpResponse.contentType)
    .send(httpResponse.body);
});

// sendBeacon survives the page unloading; a telefunc fetch may be cancelled.
app.post(playheadPath, (req, res) => {
  try {
    setHostPlayhead(JSON.parse(req.body));
  } catch {
    // Not JSON: ignore.
  }
  res.sendStatus(HttpStatusCode.NoContent);
});

app.get(m3u8Path, compression({ filter: () => true }), async (_, res) => {
  const { vizM3u8 } = await import("./vizM3u8");
  const m3u8 = await vizM3u8();

  // AirPlay receivers reload this playlist continuously; never serve a stale copy.
  return res
    .set("Cache-Control", "no-cache, no-store")
    .type("application/vnd.apple.mpegurl")
    .send(m3u8);
});

app.get(`${previewPath}/:file`, async (req, res) => {
  const queueId = req.params.file.match(/^(.+)\.m3u8$/)?.[1];
  if (!queueId) return res.sendStatus(HttpStatusCode.NotFound);

  const { previewM3u8 } = await import("./previewM3u8");
  await Promise.all([QueuesDb.read(), VideosDb.read()]);
  const queue = QueuesDb.getQueue(queueId);
  if (!queue) return res.sendStatus(HttpStatusCode.NotFound);

  return res
    .set("Cache-Control", "no-cache, no-store")
    .type("application/vnd.apple.mpegurl")
    .send(previewM3u8(queue.items, (id) => VideosDb.getVideo(id)));
});

app.use(hlsPath, express.static(hlsDir));

app.get(eventsPath, async (req, res) => {
  res.writeHead(HttpStatusCode.Ok, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Content-Encoding": "none",
    Connection: "keep-alive",
  });

  const eventNames = [...serverEventNames, controlEventName];
  const listeners = eventNames.map((eventName) => {
    const listener = (payload?: unknown) =>
      res.write(
        `event: ${eventName}\ndata:${payload === undefined ? "" : ` ${JSON.stringify(payload)}`}\n\n`
      );
    vizEventEmitter.on(eventName, listener);
    return [eventName, listener] as const;
  });

  // The emitter is global: without this, every page load and reconnect
  // leaves listeners behind that write to a closed response forever.
  req.on("close", () => {
    listeners.forEach(([eventName, listener]) =>
      vizEventEmitter.off(eventName, listener)
    );
    res.end();
  });
});

// Guests (any device but this machine) get the guest page; the host gets the
// app, as does any device that asks for it with ?host (it acts as a remote).
app.get(["/", "/index.html"], (req, _res, next) => {
  const rewrite = guestRewrite(
    req.path,
    req.socket.remoteAddress,
    "host" in req.query
  );
  if (rewrite) req.url = rewrite;
  next();
});

if (process.env.NODE_ENV === "production") {
  // Telefunc finds .telefunc files through Vite in dev; in production, list
  // them. tsx runs them from source, so there's no server build.
  const { config } = await import("telefunc");
  const root = projectRoot.replace(/\/$/, "");
  config.root = root;
  config.telefuncFiles = globSync("src/**/*.telefunc.ts", { cwd: root }).map(
    (file) => `${root}/${file}`
  );
  app.use(express.static(`${projectRoot}dist/client`));
} else {
  const vite = await import("vite");
  const viteDevMiddleware = (
    await vite.createServer({
      server: { middlewareMode: true },
    })
  ).middlewares;
  app.use(viteDevMiddleware);
}

app.listen(port, listenHost, () =>
  console.log(`viz: open ${oauthUrl} · stream/AirPlay at ${appUrl}`)
);
