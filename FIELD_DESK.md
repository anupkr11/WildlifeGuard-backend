# Incident API

Configure MONGO_URI, PORT and a random REVIEW_TOKEN (32+ characters) outside source control. Use HTTPS in deployment. Missing or short tokens disable review. Start with npm start. For isolated integration tests run node --import tsx --test incidents.test.ts with a local MongoDB server available on port 27017.

- POST /incidents accepts category, notes, observedAt (ISO date within a year), lat, lng and optional photo (JPEG data URL) and labels. The request limit is 2 MB. Images are re-encoded and metadata removed. A unique SHA-256 digest collapses identical processed images. A 64-bit difference hash flags possible duplicates within 2 km, 24 hours and the same category. At most 100 nearby candidates are checked. Inspect flags manually.
- GET /incidents/risk returns one-degree cells with at least three verified or resolved conflict reports over 84 days. The expected next week count is (12-week total + 4-week total) / 16. Six reports spanning three active weeks are required for an estimate.
- GET /incidents/review?status=Pending&page=0 returns private evidence, six reports per page. Set Authorization to Bearer followed by the private token.
- PATCH /incidents/review/:id accepts a status of Verified or Rejected for pending reports and Resolved for verified reports. Verifying a flagged report confirms it as independent.

The reviewer token is shared. This prototype does not provide individual audit trails or automatic evidence deletion. Use non-sensitive test data until access and retention policies are in place.
