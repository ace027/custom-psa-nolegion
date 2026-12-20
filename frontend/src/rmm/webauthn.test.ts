import { afterEach, describe, expect, it, vi } from "vitest";
import { b64urlToBytes, bytesToB64url, registerKey, signGrant } from "./webauthn";

const u8 = (...n: number[]) => new Uint8Array(n);
const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));

afterEach(() => { vi.unstubAllGlobals(); });

describe("base64url", () => {
  it("round-trips without padding and with - and _", () => {
    const bytes = u8(251, 255, 254, 1, 2);
    const s = bytesToB64url(bytes);
    expect(s).toBe("-__-AQI");
    expect(s).not.toContain("=");
    expect([...b64urlToBytes(s)]).toEqual([...bytes]);
    expect(bytesToB64url(bytes.buffer)).toBe(s);
  });
});

describe("ceremonies", () => {
  it("registerKey posts begin then finish with unpadded base64url", async () => {
    const calls: { path: string; body: string | null }[] = [];
    vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
      calls.push({ path: raw, body: (init?.body as string) ?? null });
      if (raw.endsWith("/begin")) {
        return json({ challenge_id: "c1", challenge_b64url: "AQID", rp_id: "psa.test", user_id_b64url: "BAUG", user_name: "ann", user_display_name: "Ann", timeout_ms: 60000, pub_key_cred_params: [-7, -8], exclude_credentials_b64url: ["Bw"] });
      }
      return json({}, 201);
    }));
    const create = vi.fn().mockResolvedValue({ response: { attestationObject: u8(251, 255).buffer, clientDataJSON: u8(1).buffer } });
    vi.stubGlobal("navigator", { credentials: { create } });
    await registerKey();
    const pk = create.mock.calls[0][0].publicKey;
    expect(pk.rp).toEqual({ id: "psa.test", name: "psa.test" });
    expect(pk.attestation).toBe("direct");
    expect([...new Uint8Array(pk.user.id)]).toEqual([4, 5, 6]);
    expect(pk.user.name).toBe("ann");
    expect(pk.user.displayName).toBe("Ann");
    expect(pk.pubKeyCredParams).toEqual([{ type: "public-key", alg: -7 }, { type: "public-key", alg: -8 }]);
    expect(pk.timeout).toBe(60000);
    expect(pk.excludeCredentials).toHaveLength(1);
    expect(pk.authenticatorSelection).toEqual({ userVerification: "required", residentKey: "discouraged" });
    expect(calls[1].path).toContain("register/finish");
    expect(JSON.parse(calls[1].body!)).toEqual({ challenge_id: "c1", attestation_object_b64url: "-_8", client_data_json_b64url: "AQ" });
  });

  it("registerKey does not call finish when the prompt is cancelled", async () => {
    const fetchMock = vi.fn(() => json({ challenge_id: "c1", challenge_b64url: "AQID", rp_id: "psa.test", user_id_b64url: "BAUG", user_name: "ann", user_display_name: "Ann" }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { credentials: { create: vi.fn().mockRejectedValue(new DOMException("x", "NotAllowedError")) } });
    await expect(registerKey()).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("signGrant returns the four fields", async () => {
    const get = vi.fn().mockResolvedValue({
      rawId: u8(1, 2).buffer,
      response: { authenticatorData: u8(3).buffer, clientDataJSON: u8(4).buffer, signature: u8(5).buffer },
    });
    vi.stubGlobal("navigator", { credentials: { get } });
    const out = await signGrant({ challenge_b64url: "AQID", allow_credentials: ["AQI"], rp_id: "psa.test" });
    const pk = get.mock.calls[0][0].publicKey;
    expect(pk.rpId).toBe("psa.test");
    expect(pk.allowCredentials).toHaveLength(1);
    expect(pk.userVerification).toBe("required");
    expect(out).toEqual({ credential_id_b64url: "AQI", authenticator_data_b64url: "Aw", client_data_json_b64url: "BA", signature_b64url: "BQ" });
  });
});
