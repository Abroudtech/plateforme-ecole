#!/usr/bin/env python3
"""Certificat et profil de distribution, le temps d'une fabrication sur GitHub.

Les machines GitHub sont neuves à chaque fois : la clé privée d'un certificat
créé lors d'une fabrication précédente n'existe plus. On crée donc, via l'API
App Store Connect, un certificat « Apple Distribution » et un profil App Store
neufs, puis on les révoque à la fin (cela n'affecte pas les versions déjà
envoyées chez Apple).

  signature.py preparer <csr.pem> <dossier>   -> cert.cer, profil.mobileprovision, ids.env
  signature.py revoquer <dossier>

Variables : ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID.
Bibliothèque standard seulement (la signature ES256 passe par openssl).
"""
import base64, json, os, subprocess, sys, time, urllib.error, urllib.request

API = "https://api.appstoreconnect.apple.com/v1"
PROFILE_PREFIX = "Ma Plume CI"


def b64url(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def der_to_raw(der: bytes) -> bytes:
    """Signature ECDSA DER (SEQUENCE de deux INTEGER) -> r||s sur 32 octets chacun."""
    def read_int(buf, i):
        assert buf[i] == 0x02
        n = buf[i + 1]
        v = buf[i + 2 : i + 2 + n]
        return int.from_bytes(v, "big"), i + 2 + n
    i = 2 if der[1] < 0x80 else 2 + (der[1] & 0x7F)
    r, i = read_int(der, i)
    s, _ = read_int(der, i)
    return r.to_bytes(32, "big") + s.to_bytes(32, "big")


def token() -> str:
    header = {"alg": "ES256", "kid": os.environ["ASC_KEY_ID"], "typ": "JWT"}
    now = int(time.time())
    payload = {"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"}
    msg = (b64url(json.dumps(header).encode()) + "." + b64url(json.dumps(payload).encode())).encode()
    der = subprocess.run(["openssl", "dgst", "-sha256", "-sign", os.environ["ASC_KEY_PATH"]], input=msg, capture_output=True, check=True).stdout
    return msg.decode() + "." + b64url(der_to_raw(der))


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None)
    req.add_header("Authorization", "Bearer " + token())
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        sys.exit(f"API Apple {method} {path} : {e.code} {e.read().decode()[:800]}")


def delete_old_profiles():
    for p in call("GET", "/profiles?limit=200")["data"]:
        if p["attributes"]["name"].startswith(PROFILE_PREFIX):
            call("DELETE", "/profiles/" + p["id"])


def preparer(csr_path, out):
    bundle = os.environ.get("BUNDLE_ID", "fr.abroudtech.ecole")
    ids = [b for b in call("GET", "/bundleIds?filter[identifier]=" + bundle)["data"] if b["attributes"]["identifier"] == bundle]
    if not ids:
        sys.exit(f"Identifiant {bundle} introuvable dans le compte Apple (Certificates, IDs & Profiles > Identifiers).")
    csr = open(csr_path).read()
    cert = call("POST", "/certificates", {"data": {"type": "certificates", "attributes": {"certificateType": "DISTRIBUTION", "csrContent": csr}}})["data"]
    open(os.path.join(out, "cert.cer"), "wb").write(base64.b64decode(cert["attributes"]["certificateContent"]))
    delete_old_profiles()
    name = f"{PROFILE_PREFIX} {os.environ.get('GITHUB_RUN_NUMBER', int(time.time()))}"
    prof = call("POST", "/profiles", {"data": {"type": "profiles", "attributes": {"name": name, "profileType": "IOS_APP_STORE"},
        "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": ids[0]["id"]}},
                          "certificates": {"data": [{"type": "certificates", "id": cert["id"]}]}}}})["data"]
    open(os.path.join(out, "profil.mobileprovision"), "wb").write(base64.b64decode(prof["attributes"]["profileContent"]))
    with open(os.path.join(out, "ids.env"), "w") as f:
        f.write(f"CERT_ID={cert['id']}\nPROFILE_ID={prof['id']}\nPROFILE_NAME=\"{name}\"\nPROFILE_UUID={prof['attributes']['uuid']}\n")
    print("Certificat", cert["id"], "et profil", name, "créés.")


def revoquer(out):
    env = dict(l.strip().split("=", 1) for l in open(os.path.join(out, "ids.env")) if "=" in l)
    call("DELETE", "/profiles/" + env["PROFILE_ID"])
    call("DELETE", "/certificates/" + env["CERT_ID"])
    print("Certificat et profil temporaires révoqués.")


if __name__ == "__main__":
    if sys.argv[1] == "preparer":
        preparer(sys.argv[2], sys.argv[3])
    else:
        revoquer(sys.argv[2])
