# WildlifeGuard API

TypeScript, Express and MongoDB power the [WildlifeGuard frontend](https://github.com/anupkr11/WildlifeGuard_). Field Desk supports public incident reporting, private triage and weekly forecasts.

## Run locally

Use Node 22.15+ and a running MongoDB instance. Run npm ci. Set MONGO_URI and PORT in an ignored .env file. Use mongodb://127.0.0.1:27017/wildlifeguard_local and port 3000 for development. Run npm start.

Reporting pauses until an administrator exists. In PowerShell, provision a named account from the backend directory against the intended database. Use a unique password of 14–128 characters. Repeating the command for an existing name rotates credentials and revokes sessions.

```powershell
$env:STAFF_PASSWORD = Read-Host -MaskInput "New staff password"
try { npm run staff -- desk_admin admin } finally { Remove-Item Env:STAFF_PASSWORD }
```

Use a separate name with role reviewer for staff who verify or reject evidence. Only admins can resolve verified cases. Credentials use salted scrypt hashes. Opaque sessions expire after an hour. Keep secrets out of git. Use HTTPS, restrict database access and define evidence retention before accepting sensitive data.

## Reproduce the benchmark

Run npm run benchmark to refresh routes/benchmark.json from [NYC Parks](https://data.cityofnewyork.us/d/fuhs-xmg2) and [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api). Data providers may revise records.

We counted 5,310 native animal response rows by initial call date from January 7, 2019 through December 28, 2025. After a 12-week warm-up, 301 weekly examples trained a ridge regression with seasonal sine and cosine terms, lagged counts and previous-week temperature and precipitation. The final 51 weeks were withheld. Each prediction uses observed history through the prior week. Archived weather may have a publication delay.

| One-week forecast | Mean absolute error in reports/week |
| --- | ---: |
| Previous four weeks' mean | 4.00 |
| Ridge regression | 3.62 |

The 9.5% lower error is specific to NYC response volume. No NYC coefficients are applied to local conflict reports. Local models use a two-week weather lag, a separate eight-week validation window and a weighted comparison baseline. These estimates cannot establish wildlife presence or personal safety.

## Checks and architecture

Run npm run build and npm test. Integration tests use a temporary local MongoDB database. See [API notes](FIELD_DESK.md) for review transitions, duplicate detection and map privacy. Object labels and text rules are unverified review hints. No automated determination of criminal conduct is made.
