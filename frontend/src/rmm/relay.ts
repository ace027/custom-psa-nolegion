/** The relay address, or null. The single-use ticket in wsUrl must only go to the RMM origin, so wsUrl has to be a plain absolute path. */
export function relayTarget(wsBase: string, wsUrl: string): string | null {
  try {
    const built = new URL(wsUrl, wsBase);
    return /^\/(?!\/)/.test(wsUrl) && built.origin === new URL(wsBase).origin ? built.href : null;
  } catch {
    return null;
  }
}
