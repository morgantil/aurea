/**
 * Simulador mínimo de autenticador WebAuthn para pruebas, sin navegador.
 *
 * No reemplaza la verificación real: construye una ceremonia válida (par de claves EC P-256,
 * authenticatorData, clientDataJSON, firma) y la hace pasar por la verificación real de
 * @simplewebauthn/server. Si la librería cambiara su validación, esto lo notaría — a diferencia
 * de simular la respuesta de la librería.
 */
import {
  createHash,
  createSign,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
} from "node:crypto";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

/** Convierte un Buffer de Node a un Uint8Array respaldado por un ArrayBuffer propio, no
 * compartido — es el tipo exacto que pide @simplewebauthn/server en sus firmas estrictas. */
function u8(buffer: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;
}

export interface AutenticadorFalso {
  privateKey: KeyObject;
  publicKey: KeyObject;
  credentialId: Buffer;
}

export function crearAutenticadorFalso(): AutenticadorFalso {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return { publicKey, privateKey, credentialId: randomBytes(16) };
}

function cosePublicKey(publicKey: KeyObject): Uint8Array {
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const map = new Map<number, number | Uint8Array>();
  map.set(1, 2); // kty: EC2
  map.set(3, -7); // alg: ES256
  map.set(-1, 1); // crv: P-256
  map.set(-2, u8(Buffer.from(jwk.x, "base64url")));
  map.set(-3, u8(Buffer.from(jwk.y, "base64url")));
  return isoCBOR.encode(map);
}

function authenticatorData(
  rpId: string,
  counter: number,
  attestedCredential?: { credentialId: Buffer; coseKey: Uint8Array },
): Buffer {
  const rpIdHash = createHash("sha256").update(rpId).digest();
  const flags = Buffer.from([attestedCredential ? 0x45 : 0x05]); // UP+UV(+AT si registra)
  const counterBuf = Buffer.alloc(4);
  counterBuf.writeUInt32BE(counter);
  if (!attestedCredential) return Buffer.concat([rpIdHash, flags, counterBuf]);

  const aaguid = Buffer.alloc(16);
  const credIdLen = Buffer.alloc(2);
  credIdLen.writeUInt16BE(attestedCredential.credentialId.length);
  return Buffer.concat([
    rpIdHash,
    flags,
    counterBuf,
    aaguid,
    credIdLen,
    attestedCredential.credentialId,
    Buffer.from(attestedCredential.coseKey),
  ]);
}

function clientDataJSON(
  type: "webauthn.create" | "webauthn.get",
  challenge: string,
  origin: string,
): string {
  return isoBase64URL.fromBuffer(
    u8(Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }), "utf8")),
  );
}

/** Respuesta de registro, lista para pasarle a `verifyRegistrationResponse` (vía la ruta HTTP). */
export function construirRespuestaDeRegistro(input: {
  rpId: string;
  origin: string;
  challenge: string;
  autenticador: AutenticadorFalso;
}) {
  const coseKey = cosePublicKey(input.autenticador.publicKey);
  const authData = authenticatorData(input.rpId, 0, {
    credentialId: input.autenticador.credentialId,
    coseKey,
  });

  const attestationObjectMap = new Map<string, string | Map<string, never> | Uint8Array>();
  attestationObjectMap.set("fmt", "none");
  attestationObjectMap.set("attStmt", new Map<string, never>());
  attestationObjectMap.set("authData", u8(authData));

  return {
    id: isoBase64URL.fromBuffer(u8(input.autenticador.credentialId)),
    rawId: isoBase64URL.fromBuffer(u8(input.autenticador.credentialId)),
    response: {
      clientDataJSON: clientDataJSON("webauthn.create", input.challenge, input.origin),
      attestationObject: isoBase64URL.fromBuffer(
        u8(Buffer.from(isoCBOR.encode(attestationObjectMap))),
      ),
      transports: ["internal"],
    },
    type: "public-key",
    clientExtensionResults: {},
  };
}

/** Respuesta de login, firmada con la misma clave privada que "registró" el autenticador falso. */
export function construirRespuestaDeLogin(input: {
  rpId: string;
  origin: string;
  challenge: string;
  autenticador: AutenticadorFalso;
  counter: number;
}) {
  const authData = authenticatorData(input.rpId, input.counter);
  const clientData = clientDataJSON("webauthn.get", input.challenge, input.origin);
  const clientDataHash = createHash("sha256").update(isoBase64URL.toBuffer(clientData)).digest();
  const signedData = Buffer.concat([authData, clientDataHash]);
  const signature = createSign("SHA256").update(signedData).sign(input.autenticador.privateKey);

  return {
    id: isoBase64URL.fromBuffer(u8(input.autenticador.credentialId)),
    rawId: isoBase64URL.fromBuffer(u8(input.autenticador.credentialId)),
    response: {
      clientDataJSON: clientData,
      authenticatorData: isoBase64URL.fromBuffer(u8(authData)),
      signature: isoBase64URL.fromBuffer(u8(signature)),
    },
    type: "public-key",
    clientExtensionResults: {},
  };
}
