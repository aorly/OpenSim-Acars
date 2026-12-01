export interface UpdateInfo {
  latestVersion: string;
  downloadUrl: string;
  releaseNotes: string;
}

function isNewerSemver(latest: string, current: string): boolean {
  const a = latest.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const b = current.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return false;
}

export async function checkForAppUpdate(
  githubRepo: string,
  currentVersion: string,
): Promise<UpdateInfo | null> {
  if (!githubRepo || !githubRepo.includes("/")) return null;
  const url = `https://api.github.com/repos/${githubRepo}/releases/latest`;

  try {
    let text: string;
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<{ status: number; body: string }>("native_http_request", {
        req: {
          url,
          method: "GET",
          headers: { Accept: "application/vnd.github+json", "User-Agent": "JGO-ACARS" },
          body: null,
        },
      });
      if (res.status < 200 || res.status >= 300) return null;
      text = res.body;
    } else {
      const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) return null;
      text = await res.text();
    }

    const data = JSON.parse(text) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const tag = data.tag_name ?? "";
    if (!tag || !isNewerSemver(tag, currentVersion)) return null;

    const exeAsset = data.assets?.find((a) => a.name?.endsWith("-setup.exe") || a.name?.endsWith(".msi"));
    return {
      latestVersion: tag,
      downloadUrl: exeAsset?.browser_download_url ?? data.html_url ?? `https://github.com/${githubRepo}/releases`,
      releaseNotes: data.body ?? "",
    };
  } catch {
    return null;
  }
}
