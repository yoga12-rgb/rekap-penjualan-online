import { describe, expect, it } from "vitest";
import {
  decodeHtmlEntities,
  extractContinueUrlFromConsent,
  isAllowedGoogleReviewUrl,
  isGoogleReviewCategoryName,
  normalizeGoogleReviewUrl,
  parseGoogleReviewHtmlMetadata,
  sanitizeGoogleReviewSnapshot,
  validateGoogleReviewUrl,
} from "./googleReview";

describe("googleReview helpers", () => {
  describe("isGoogleReviewCategoryName", () => {
    it("matches Google Review compliment category names case-insensitively", () => {
      expect(isGoogleReviewCategoryName("Compliment / Google Review")).toBe(true);
      expect(isGoogleReviewCategoryName("Google Review")).toBe(true);
      expect(isGoogleReviewCategoryName("  compliment google review ")).toBe(true);
    });

    it("ignores non-review categories", () => {
      expect(isGoogleReviewCategoryName("Expired / Kedaluwarsa")).toBe(false);
      expect(isGoogleReviewCategoryName("Rusak / Hama")).toBe(false);
      expect(isGoogleReviewCategoryName(null)).toBe(false);
      expect(isGoogleReviewCategoryName("")).toBe(false);
    });
  });

  describe("validateGoogleReviewUrl & isAllowedGoogleReviewUrl", () => {
    it("accepts valid HTTPS Google Maps and review share links", () => {
      const validUrls = [
        "https://maps.app.goo.gl/AbCdEf123",
        "https://goo.gl/maps/xyz123",
        "https://www.google.com/maps/reviews/@-6.3,106.7,17z/data=!4m8!14m7!1m6!2m5!1sChZDSUhN",
        "https://maps.google.co.id/maps?cid=123456",
        "https://share.google/abc123",
        "https://g.co/kgs/xyz789",
      ];
      for (const url of validUrls) {
        expect(isAllowedGoogleReviewUrl(url), `allowed: ${url}`).toBe(true);
        expect(validateGoogleReviewUrl(url), `validated: ${url}`).toEqual({
          valid: true,
          value: url,
        });
      }
    });

    it("rejects non-HTTPS, SSRF targets, non-Google domains, credentials, custom ports, and generic roots", () => {
      const invalidUrls = [
        "",
        "http://maps.app.goo.gl/AbCdEf123",
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "https://evil.com/maps/review",
        "https://maps.app.goo.gl.evil.com/AbCd",
        "https://169.254.169.254/latest/meta-data/",
        "https://localhost/maps",
        "https://user:pass@maps.app.goo.gl/AbCd",
        "https://maps.app.goo.gl:8443/AbCd",
        "https://www.google.com/",
        "https://goo.gl/other",
      ];
      for (const url of invalidUrls) {
        expect(isAllowedGoogleReviewUrl(url), `rejected: ${url}`).toBe(false);
        expect(validateGoogleReviewUrl(url).valid, `invalid: ${url}`).toBe(false);
      }
    });
  });

  describe("normalizeGoogleReviewUrl", () => {
    it("strips volatile share query parameters while preserving short-link slug case", () => {
      const a = normalizeGoogleReviewUrl("https://maps.app.goo.gl/AbCdEf?g_st=aw&utm_source=wa");
      const b = normalizeGoogleReviewUrl("https://maps.app.goo.gl/AbCdEf?g_st=ic&hl=id&entry=tts");
      const c = normalizeGoogleReviewUrl("https://maps.app.goo.gl/abcdef?g_st=aw");

      expect(a).toBe("https://maps.app.goo.gl/AbCdEf");
      expect(b).toBe("https://maps.app.goo.gl/AbCdEf");
      expect(c).toBe("https://maps.app.goo.gl/abcdef");
      expect(a).not.toBe(c);
    });

    it("extracts canonical review ID from expanded Google Maps URLs", () => {
      const expanded1 =
        "https://www.google.com/maps/reviews/@-6.30,106.75,17z/data=!4m8!14m7!1m6!2m5!1sChZDSUhNMG9nS0VJQ0FnSUNlX2Z1ckFREAE!2m1!1s0x0:0x1!3m1!1s2@1:CAIQ";
      const expanded2 =
        "https://www.google.co.id/maps/place/Rajaklana/data=!4m6!3m5!1sChZDSUhNMG9nS0VJQ0FnSUNlX2Z1ckFREAE!2m1!1s0x0:0x1?hl=id&g_st=ic";
      expect(normalizeGoogleReviewUrl("https://maps.app.goo.gl/short1", expanded1)).toBe(
        "gmap-review:ChZDSUhNMG9nS0VJQ0FnSUNlX2Z1ckFREAE",
      );
      expect(normalizeGoogleReviewUrl("https://maps.app.goo.gl/short2", expanded2)).toBe(
        "gmap-review:ChZDSUhNMG9nS0VJQ0FnSUNlX2Z1ckFREAE",
      );
    });

    it("ignores consent.google.com resolved URLs and falls back to original URL", () => {
      expect(
        normalizeGoogleReviewUrl(
          "https://maps.app.goo.gl/AbCd123?g_st=aw",
          "https://consent.google.com/m?continue=https://www.google.com/maps",
        ),
      ).toBe("https://maps.app.goo.gl/AbCd123");
    });

    it("extracts allowed continue URL from consent.google.com redirect", () => {
      const target =
        "https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Freviews%2F%40-6%2C106%2Fdata%3D!1sChZDSUhNMG9n";
      expect(extractContinueUrlFromConsent(target)).toBe(
        "https://www.google.com/maps/reviews/@-6,106/data=!1sChZDSUhNMG9n",
      );
      expect(
        extractContinueUrlFromConsent("https://consent.google.com/m?continue=https%3A%2F%2Fevil.com"),
      ).toBeNull();
    });
  });

  describe("parseGoogleReviewHtmlMetadata & decodeHtmlEntities", () => {
    it("parses English Google review OG metadata", () => {
      const html = `
        <html><head>
          <meta property="og:title" content="Google review of Abon Gulung Rajaklana - Pahlawan by Budi Santoso" />
          <meta property="og:description" content="&#9733;&#9733;&#9733;&#9733;&#9733; &quot;Enak banget, pelayanan ramah &amp; cepat!&quot;" />
        </head></html>
      `;
      expect(decodeHtmlEntities("a &amp; b &quot;c&#39;d&#x27;e")).toBe("a & b \"c'd'e");
      const meta = parseGoogleReviewHtmlMetadata(html, "https://www.google.com/maps/reviews/abc");
      expect(meta.place_name).toBe("Abon Gulung Rajaklana - Pahlawan");
      expect(meta.reviewer_name).toBe("Budi Santoso");
      expect(meta.rating).toBe(5);
      expect(meta.comment).toBe("Enak banget, pelayanan ramah & cepat!");
      expect(meta.resolved_url).toBe("https://www.google.com/maps/reviews/abc");
    });

    it("parses Indonesian Google review OG metadata and reversed meta attributes", () => {
      const html = `
        <html><head>
          <meta content="Ulasan Google untuk Rajaklana Ciputat oleh Siti Rahma" property="og:title" />
          <meta content="★★★★☆ · Mantap rasanya" property="og:description" />
        </head></html>
      `;
      const meta = parseGoogleReviewHtmlMetadata(html, null);
      expect(meta.place_name).toBe("Rajaklana Ciputat");
      expect(meta.reviewer_name).toBe("Siti Rahma");
      expect(meta.rating).toBe(4);
      expect(meta.comment).toBe("Mantap rasanya");
    });

    it("ignores generic Google Maps boilerplate descriptions", () => {
      const html = `
        <html><head>
          <meta property="og:title" content="Google Maps" />
          <meta property="og:description" content="Find local businesses, view maps and get driving directions in Google Maps." />
        </head></html>
      `;
      const meta = parseGoogleReviewHtmlMetadata(html, null);
      expect(meta.comment).toBeNull();
      expect(meta.reviewer_name).toBeNull();
      expect(meta.rating).toBeNull();
      expect(meta.place_name).toBeNull();
      expect(meta.source).toBe("manual");
    });

    it("ignores Indonesian Google Maps boilerplate tagline and parses mengenai/tentang titles", () => {
      const boilerplateHtml = `
        <html><head>
          <meta content="Google Maps" property="og:title" />
          <meta content="Mencari bisnis lokal, melihat peta, dan melihat rute di Google Maps." property="og:description" />
        </head></html>
      `;
      const boilerplateMeta = parseGoogleReviewHtmlMetadata(boilerplateHtml, null);
      expect(boilerplateMeta.comment).toBeNull();
      expect(boilerplateMeta.reviewer_name).toBeNull();
      expect(boilerplateMeta.place_name).toBeNull();
      expect(boilerplateMeta.rating).toBeNull();
      expect(boilerplateMeta.source).toBe("manual");

      const placeOnlyHtml = `
        <html><head>
          <meta content="Ulasan Google mengenai Abon Gulung &amp; Bolu Susu Rajaklana" property="og:title" />
          <meta content="★★★★★" property="og:description" />
        </head></html>
      `;
      const placeOnlyMeta = parseGoogleReviewHtmlMetadata(placeOnlyHtml, null);
      expect(placeOnlyMeta.place_name).toBe("Abon Gulung & Bolu Susu Rajaklana");
      expect(placeOnlyMeta.reviewer_name).toBeNull();
      expect(placeOnlyMeta.rating).toBe(5);
      expect(placeOnlyMeta.comment).toBeNull();
      expect(placeOnlyMeta.source).toBe("auto");

      const withAuthorHtml = `
        <html><head>
          <meta content="Ulasan Google mengenai Rajaklana oleh Andi" property="og:title" />
          <meta content="★★★★☆ · Mantap" property="og:description" />
        </head></html>
      `;
      const withAuthorMeta = parseGoogleReviewHtmlMetadata(withAuthorHtml, null);
      expect(withAuthorMeta.place_name).toBe("Rajaklana");
      expect(withAuthorMeta.reviewer_name).toBe("Andi");
      expect(withAuthorMeta.rating).toBe(4);
      expect(withAuthorMeta.comment).toBe("Mantap");
    });
  });

  describe("sanitizeGoogleReviewSnapshot", () => {
    it("clamps rating, trims limits, strips unsafe resolved_url, and drops empty snapshots", () => {
      expect(sanitizeGoogleReviewSnapshot(null)).toBeNull();
      expect(
        sanitizeGoogleReviewSnapshot({
          reviewer_name: "   ",
          rating: null,
          comment: "",
          place_name: null,
          resolved_url: null,
          fetched_at: null,
          source: "manual",
        }),
      ).toBeNull();

      expect(
        sanitizeGoogleReviewSnapshot({
          reviewer_name: "  Ani  ",
          rating: 7,
          comment: "  Enak sekali  ",
          place_name: "Rajaklana",
          resolved_url: "https://evil.com/fake",
          fetched_at: "2026-12-25T01:00:00Z",
          source: "hybrid",
        }),
      ).toEqual({
        reviewer_name: "Ani",
        rating: 5,
        comment: "Enak sekali",
        place_name: "Rajaklana",
        resolved_url: null,
        fetched_at: "2026-12-25T01:00:00Z",
        source: "hybrid",
      });
    });
  });
});
