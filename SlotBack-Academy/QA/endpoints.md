# Endpoints

60 endpoints, read from `/api/docs-json` of the running API.

| Module | Method | Path | Body |
|---|---|---|---|
| Appointments | DELETE | `/api/availability/blocks/{id}` | – |
| Appointments | GET | `/api/appointments/{id}` | – |
| Appointments | GET | `/api/availability` | – |
| Appointments | GET | `/api/calendar` | – |
| Appointments | PATCH | `/api/appointments/{id}` | `UpdateAppointmentDto` |
| Appointments | POST | `/api/appointments/{id}/cancel` | `CancelDto` |
| Appointments | POST | `/api/appointments/{id}/outcome` | `OutcomeDto` |
| Appointments | POST | `/api/appointments` | `CreateAppointmentDto` |
| Appointments | POST | `/api/availability/blocks` | `BlockDto` |
| Auth and business | DELETE | `/api/auth/members/{id}` | – |
| Auth and business | GET | `/api/auth/me` | – |
| Auth and business | GET | `/api/auth/members` | – |
| Auth and business | PATCH | `/api/auth/me` | `ProfileDto` |
| Auth and business | POST | `/api/auth/login` | `LoginDto` |
| Auth and business | POST | `/api/auth/logout` | – |
| Auth and business | POST | `/api/auth/members` | `MemberDto` |
| Auth and business | POST | `/api/auth/register` | `RegisterDto` |
| Business, team and services | DELETE | `/api/services/{id}` | – |
| Business, team and services | DELETE | `/api/staff/{id}` | – |
| Business, team and services | GET | `/api/services` | – |
| Business, team and services | GET | `/api/staff` | – |
| Business, team and services | GET | `/api/studio` | – |
| Business, team and services | PATCH | `/api/services/{id}` | `ServiceDto` |
| Business, team and services | PATCH | `/api/staff/{id}` | `StaffDto` |
| Business, team and services | PATCH | `/api/studio` | `StudioDto` |
| Business, team and services | POST | `/api/services` | `ServiceDto` |
| Business, team and services | POST | `/api/staff` | `StaffDto` |
| Customer | GET | `/api/public/offer` | – |
| Customer | GET | `/api/public/receipt` | – |
| Customer | GET | `/api/public/studios/{slug}` | – |
| Customer | POST | `/api/public/offer/accept` | – |
| Customer | POST | `/api/public/offer/decline` | – |
| Customer | POST | `/api/public/offer/opt-out` | – |
| Customer | POST | `/api/public/studios/{slug}/waitlist` | `PublicEntryDto` |
| Customers | DELETE | `/api/customers/{id}` | – |
| Customers | GET | `/api/customers/{id}` | – |
| Customers | GET | `/api/customers` | – |
| Customers | PATCH | `/api/customers/{id}` | `CustomerPatchDto` |
| Customers | POST | `/api/customers` | `CustomerDto` |
| Health | GET | `/api/health/options` | – |
| Health | GET | `/api/health/practice` | – |
| Health | GET | `/api/health` | – |
| Overview and reports | GET | `/api/overview` | – |
| Overview and reports | GET | `/api/reports` | – |
| Practice tools | GET | `/api/demo/clock` | – |
| Practice tools | GET | `/api/demo/inbox` | – |
| Practice tools | POST | `/api/demo/clash` | `ClashDto` |
| Practice tools | POST | `/api/demo/clock` | `ClockDto` |
| Practice tools | POST | `/api/demo/inbox/{id}/link` | – |
| Practice tools | POST | `/api/demo/reset` | `ResetDto` |
| Recovery | GET | `/api/recoveries/{id}` | – |
| Recovery | GET | `/api/recoveries` | – |
| Recovery | POST | `/api/recoveries/{id}/close` | – |
| Recovery | POST | `/api/recoveries/{id}/confirm` | – |
| Recovery | POST | `/api/recoveries/{id}/conflict` | `ConflictDto` |
| Recovery | POST | `/api/recoveries/{id}/search` | – |
| Waitlist | GET | `/api/waitlist` | – |
| Waitlist | PATCH | `/api/waitlist/{id}` | `EntryPatchDto` |
| Waitlist | POST | `/api/waitlist/{id}/status` | `EntryActionDto` |
| Waitlist | POST | `/api/waitlist` | `StaffEntryDto` |
