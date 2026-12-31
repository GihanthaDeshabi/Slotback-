# Observed trace of case SAL-1600

Written by `SlotBack-Academy/Tools/capture.mjs` on 2026-12-31 from a real run of the practice app. Only changes and the customer's own reads are listed. IDs are aliases; tokens are hidden.

## 1. Before


**Rows before**

| Table | Observed |
|---|---|
| Appointment (original) | BOOKED, version 1 |
| Opening | none |
| Offer | none |
| Hold | none |
| Reservation, Anu Silva at 4:00 pm | APPOINTMENT for Ishan |
| Delivery | none |
| Appointment (replacement) | none |
| Paid recovered visits that day | 750000 minor units |


## 2. Staff cancel the 4:00 pm haircut

| Who | Request | Payload | Status | Answer (start) |
|---|---|---|---|---|
| Staff | `POST /api/appointments/visit-original-1/cancel` | `{"findReplacement":true}` | 200 | `{"openingId":"id-1","repeated":false,"notice":null}` |

**Rows after the cancellation**

| Table | Observed |
|---|---|
| Appointment (original) | CANCELLED, version 2 |
| Opening | OFFERING |
| Offer | Amaya OPEN |
| Hold | none |
| Reservation, Anu Silva at 4:00 pm | none |
| Delivery | OFFER CAPTURED |
| Appointment (replacement) | none |
| Paid recovered visits that day | 750000 minor units |


## 3. Ten minutes pass

| Who | Request | Payload | Status | Answer (start) |
|---|---|---|---|---|
| Staff | `POST /api/demo/clock` | `{"action":"ADVANCE","minutes":10}` | 200 | `{"now":"2026-12-30T07:40:00.000Z","mode":"PAUSED","visitEnd":"2026-12-30T09:00:00.000Z"}` |

**Rows after the first offer expired**

| Table | Observed |
|---|---|
| Appointment (original) | CANCELLED, version 2 |
| Opening | OFFERING |
| Offer | Amaya EXPIRED, Sithu OPEN |
| Hold | none |
| Reservation, Anu Silva at 4:00 pm | none |
| Delivery | OFFER CAPTURED, OFFER CAPTURED |
| Appointment (replacement) | none |
| Paid recovered visits that day | 750000 minor units |

**Decisions, in queue order**

| Person | Offered | Code | Reason |
|---|---|---|---|
| Amaya Jayasuriya | yes | OFFERED | First eligible person in the queue |
| Nimal Rathnayake | no | DURATION | Needs 90 minutes; this opening is 45 |
| Sithu Fernando | yes | OFFERED | First eligible person in the queue |

## 4. The customer accepts

| Who | Request | Payload | Status | Answer (start) |
|---|---|---|---|---|
| Staff | `POST /api/demo/inbox/id-2/link` | – | 200 | `{"url":"http://localhost:3200/offer#<hidden>"}` |
| Customer | `GET /api/public/offer` | – | 200 | `{"studioName":"Palm & Pine","type":"SALON","city":"Matara","timezone":"Asia/Colombo","currency":"LKR","firstName":"Sithu","serviceName":"Haircut","staffName":"Anu Silva","startsAt":"2026-12-30T10:30:00.000Z","endsAt":"2026-12-30T1` |
| Customer | `POST /api/public/offer/accept` | – | 200 | `{"receipt":"<hidden>"}` |
| Customer | `GET /api/public/receipt` | – | 200 | `{"studioName":"Palm & Pine","type":"SALON","city":"Matara","timezone":"Asia/Colombo","currency":"LKR","firstName":"Sithu","serviceName":"Haircut","staffName":"Anu Silva","startsAt":"2026-12-30T10:30:00.000Z","endsAt":"2026-12-30T1` |
| Customer | `GET /api/public/receipt` | – | 200 | `{"studioName":"Palm & Pine","type":"SALON","city":"Matara","timezone":"Asia/Colombo","currency":"LKR","firstName":"Sithu","serviceName":"Haircut","staffName":"Anu Silva","startsAt":"2026-12-30T10:30:00.000Z","endsAt":"2026-12-30T1` |

**Rows while the time is held**

| Table | Observed |
|---|---|
| Appointment (original) | CANCELLED, version 2 |
| Opening | HELD |
| Offer | Amaya EXPIRED, Sithu ACCEPTED |
| Hold | ACTIVE |
| Reservation, Anu Silva at 4:00 pm | HOLD for Sithu |
| Delivery | OFFER CAPTURED, OFFER CAPTURED, HOLD_PLACED CAPTURED |
| Appointment (replacement) | none |
| Paid recovered visits that day | 750000 minor units |


## 5. Staff confirm

| Who | Request | Payload | Status | Answer (start) |
|---|---|---|---|---|
| Staff | `POST /api/recoveries/id-1/confirm` | `{}` | 200 | `{"appointmentId":"id-3"}` |
| Customer | `GET /api/public/receipt` | – | 200 | `{"studioName":"Palm & Pine","type":"SALON","city":"Matara","timezone":"Asia/Colombo","currency":"LKR","firstName":"Sithu","serviceName":"Haircut","staffName":"Anu Silva","startsAt":"2026-12-30T10:30:00.000Z","endsAt":"2026-12-30T1` |

**Rows after the confirmation**

| Table | Observed |
|---|---|
| Appointment (original) | CANCELLED, version 2 |
| Opening | FILLED |
| Offer | Amaya EXPIRED, Sithu ACCEPTED |
| Hold | CONFIRMED |
| Reservation, Anu Silva at 4:00 pm | APPOINTMENT for Sithu |
| Delivery | OFFER CAPTURED, OFFER CAPTURED, HOLD_PLACED CAPTURED, CONFIRMED CAPTURED |
| Appointment (replacement) | BOOKED, RECOVERY, paidMinor empty |
| Paid recovered visits that day | 750000 minor units |


## 6. Attended and paid

| Who | Request | Payload | Status | Answer (start) |
|---|---|---|---|---|
| Staff | `POST /api/demo/clock` | `{"action":"VISIT_END"}` | 200 | `{"now":"2026-12-30T11:15:00.000Z","mode":"PAUSED","visitEnd":"2026-12-30T12:15:00.000Z"}` |
| Staff | `POST /api/appointments/id-3/outcome` | `{"outcome":"ATTENDED","paid":true}` | 200 | `{"id":"id-3","staffId":"id-4","staffName":"Anu Silva","serviceId":"id-5","serviceName":"Haircut","color":"blue","customerId":"id-6","customerName":"Sithu Fernando","customerPhone":"+94700001026","startsAt":"2026-12-30T10:30:00.000` |

**Rows after the payment**

| Table | Observed |
|---|---|
| Appointment (original) | CANCELLED, version 2 |
| Opening | FILLED |
| Offer | Amaya EXPIRED, Sithu ACCEPTED |
| Hold | CONFIRMED |
| Reservation, Anu Silva at 4:00 pm | APPOINTMENT for Sithu |
| Delivery | OFFER CAPTURED, OFFER CAPTURED, HOLD_PLACED CAPTURED, CONFIRMED CAPTURED |
| Appointment (replacement) | COMPLETED, RECOVERY, paidMinor 300000 |
| Paid recovered visits that day | 1050000 minor units |

