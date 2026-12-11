import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

const MOCK = fileURLToPath(new URL("../../../../mock-space/server.mjs", import.meta.url));

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });

export interface Mock {
  issuer: string;
  stop: () => void;
}

/** Start the mock provider on a free port and wait until it prints its banner. */
export async function startMock(): Promise<Mock> {
  const port = await freePort();
  const child: ChildProcess = spawn(process.execPath, [MOCK], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`mock exited with ${code}`)));
    child.stdout!.on("data", (d: Buffer) => d.toString().includes("mock Space") && resolve());
  });
  return { issuer: `http://127.0.0.1:${port}/auth/oidc`, stop: () => void child.kill() };
}

/** A tiny cookie jar: keeps name=value pairs, honours deletion (Max-Age=0 or an Expires in the past or an empty value). */
export class Jar {
  private cookies = new Map<string, string>();
  absorb(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair = "", ...attrs] = line.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const dead = value === "" || attrs.some((a) => /^max-age=0$/i.test(a) || (/^expires=/i.test(a) && Date.parse(a.slice(8)) < Date.now()));
      if (dead) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  get(name: string) {
    return this.cookies.get(name);
  }
  set(name: string, value: string) {
    this.cookies.set(name, value);
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}
