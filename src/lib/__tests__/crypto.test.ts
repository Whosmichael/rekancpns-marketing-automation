import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken, generatePkcePair } from "@/lib/crypto";

describe("crypto utilities", () => {
  it("encrypts and decrypts OAuth tokens round-trip", () => {
    const key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const raw = "EAAJtest_secret_token_1234567890!@#";
    const encrypted = encryptToken(raw, key);

    expect(encrypted).not.toContain(raw);
    expect(encrypted.split(":")).toHaveLength(3);
    expect(decryptToken(encrypted, key)).toBe(raw);
  });

  it("produces distinct ciphertext for the same plaintext (random IV)", () => {
    const a = encryptToken("same-secret");
    const b = encryptToken("same-secret");
    expect(a).not.toBe(b);
    expect(decryptToken(a)).toBe("same-secret");
    expect(decryptToken(b)).toBe("same-secret");
  });

  it("throws on tampered ciphertext", () => {
    const encrypted = encryptToken("secret-token");
    const tampered = `${encrypted.slice(0, -2)}XX`;
    expect(() => decryptToken(tampered)).toThrow();
  });

  it("generates valid PKCE verifier and S256 challenge", () => {
    const { codeVerifier, codeChallenge } = generatePkcePair();
    expect(codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(codeChallenge.length).toBeGreaterThanOrEqual(43);
    expect(codeVerifier).not.toBe(codeChallenge);
  });
});
