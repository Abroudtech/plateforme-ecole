import { describe, expect, it } from "vitest";
import { ANDROID_PACKAGE_ID, androidFingerprints, assetLinks } from "@/lib/mobile/config";
import { legal } from "@/lib/mobile/legal";

describe("applications mobiles", () => {
  it("publie le lien de confiance Android avec la clé d'envoi et la clé de Google Play", () => {
    const [link] = assetLinks("");
    expect(link.target.package_name).toBe(ANDROID_PACKAGE_ID);
    expect(link.target.sha256_cert_fingerprints).toEqual([
      "E5:47:2C:97:A4:40:E0:04:D7:10:D5:B9:C4:BC:9A:FA:A5:A8:2C:60:18:C0:85:E5:B1:75:75:DA:22:F4:98:FE",
      "27:23:D1:42:9C:74:61:79:AE:D9:E0:79:F4:AA:2C:B2:79:7D:C9:69:75:55:9B:FF:AB:0C:C6:0F:66:E2:6C:78",
    ]);
  });

  it("ajoute l'empreinte de Google donnée sur Render, sans doublon ni valeur invalide", () => {
    const google = "aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99:aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99";
    const list = androidFingerprints(`${google}, pas-une-empreinte, ${google.toUpperCase()}`);
    expect(list).toHaveLength(3);
    expect(list[2]).toBe(google.toUpperCase());
  });

  it("a les mêmes sections de confidentialité en français et en arabe", () => {
    expect(legal.ar.privacy).toHaveLength(legal.fr.privacy.length);
    expect(legal.ar.deletion).toHaveLength(legal.fr.deletion.length);
  });
});
