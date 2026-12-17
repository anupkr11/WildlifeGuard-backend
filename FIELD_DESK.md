# Incident API

Configure MONGO_URI and PORT, then provision staff using the README. Use HTTPS in deployment. POST /incidents/login with name and password for a one-hour bearer token. DELETE /incidents/review/session signs out. GET /incidents/review/events streams change notifications to authenticated clients. Start with npm start. For isolated integration tests run node --import tsx --test incidents.test.ts with a local MongoDB server available on port 27017.

- POST /incidents accepts category, notes, observedAt (ISO date within a year), lat, lng and optional photo (JPEG data URL) and labels. The request limit is 2 MB. Images are re-encoded and metadata removed. A unique SHA-256 digest collapses identical processed images. A 64-bit difference hash flags possible duplicates within 2 km, 24 hours and the same category. At most 100 nearby candidates are checked. Inspect flags manually.
- GET /incidents/risk returns one-degree cells with at least three verified or resolved conflict reports over 84 days. The baseline next week count is (12-week total + 4-week total) / 16. Six reports spanning three active weeks are required for an estimate.
- GET /incidents/review?status=Pending&page=0 returns private evidence, six reports per page. Set Authorization to Bearer followed by the private token.
- PATCH /incidents/review/:id accepts a status of Verified or Rejected for pending reports and Resolved for verified reports. Verifying a flagged report confirms it as independent.

The top five eligible areas compare a ridge forecast with the baseline when at least 20 weeks are active and reports exist early in the window. Only a lower validation error replaces the baseline. Staff decisions are recorded by username and time. This prototype does not automatically delete evidence. Use non-sensitive test data until access and retention policies are in place.
