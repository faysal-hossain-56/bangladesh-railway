const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*" }
});

app.use(express.static(__dirname));
app.use(express.json());

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

const ONE_MINUTE_MS = 60 * 1000;

const ROUTES_DATA = {
    "Dhaka to Cox's Bazar": {
        fromStation: "Dhaka",
        toStation: "Cox's Bazar",
        trains: [
            {
                id: "816",
                name: "Parjotak Express (816)",
                departure: "6:15 AM",
                arrival: "2:40 PM",
                offDay: "Wednesday",
                fares: { S_Chair: 754, Snigdha: 1443, AC_S: 1728 }
            },
            {
                id: "722",
                name: "Mohanagar Express (722)",
                departure: "8:30 PM",
                arrival: "6:00 AM",
                offDay: "Sunday",
                fares: { S_Chair: 685, Snigdha: 1311, AC_B: 2408 }
            },
            {
                id: "814",
                name: "Cox's Bazar Express (814)",
                departure: "11:00 PM",
                arrival: "7:20 AM",
                offDay: "Monday",
                fares: { S_Chair: 754, Snigdha: 1443, AC_B: 2644 }
            }
        ]
    },
    "Cox's Bazar to Dhaka": {
        fromStation: "Cox's Bazar",
        toStation: "Dhaka",
        trains: [
            {
                id: "815",
                name: "Parjotak Express (815)",
                departure: "7:45 PM",
                arrival: "4:20 AM",
                offDay: "Wednesday",
                fares: { S_Chair: 754, Snigdha: 1443, AC_B: 2644 }
            },
            {
                id: "721",
                name: "Mohanagar Express (721)",
                departure: "9:00 AM",
                arrival: "6:30 PM",
                offDay: "Sunday",
                fares: { S_Chair: 685, Snigdha: 1311, AC_S: 1570 }
            },
            {
                id: "813",
                name: "Cox's Bazar Express (813)",
                departure: "12:30 PM",
                arrival: "9:00 PM",
                offDay: "Tuesday",
                fares: { S_Chair: 754, Snigdha: 1443, AC_S: 1728 }
            }
        ]
    },
    "Dhaka to Chittagong": {
        fromStation: "Dhaka",
        toStation: "Chittagong",
        trains: [
            {
                id: "704",
                name: "Mohanagar Express (704)",
                departure: "9:20 PM",
                arrival: "3:10 AM",
                offDay: "None",
                fares: { S_Chair: 345, Snigdha: 663, AC_B: 995 }
            },
            {
                id: "802",
                name: "Chattala Express (802)",
                departure: "6:45 AM",
                arrival: "1:15 PM",
                offDay: "Friday",
                fares: { S_Chair: 345, Snigdha: 663, AC_S: 794 }
            }
        ]
    },
    "Dhaka to Sylhet": {
        fromStation: "Dhaka",
        toStation: "Sylhet",
        trains: [
            {
                id: "702",
                name: "Suborno / Parabat Express (702)",
                departure: "6:35 AM",
                arrival: "1:20 PM",
                offDay: "Monday",
                fares: { S_Chair: 320, Snigdha: 610, AC_S: 730 }
            },
            {
                id: "774",
                name: "Kalni Express (774)",
                departure: "2:55 PM",
                arrival: "9:40 PM",
                offDay: "Friday",
                fares: { S_Chair: 320, Snigdha: 610, AC_B: 915 }
            }
        ]
    },
    "Dhaka to Parbatipur": {
        fromStation: "Dhaka",
        toStation: "Parbatipur",
        trains: [
            {
                id: "757",
                name: "Drutojan Express (757)",
                departure: "8:00 PM",
                arrival: "4:30 AM",
                offDay: "None",
                fares: { S_Chair: 430, Snigdha: 825, AC_S: 990 }
            },
            {
                id: "765",
                name: "Nilsagar Express (765)",
                departure: "6:40 AM",
                arrival: "2:50 PM",
                offDay: "Wednesday",
                fares: { S_Chair: 430, Snigdha: 825, AC_B: 1235 }
            }
        ]
    }
};

function freshRandomInt(min, max) {
    return crypto.randomInt(min, max + 1);
}

function getSeatCountsPerMinute(routeName, trainId, fareKeys) {
    const minuteIndex = Math.floor(Date.now() / ONE_MINUTE_MS);
    const seatsByClass = {};

    fareKeys.forEach((cls, idx) => {
        const hash = crypto
            .createHash('sha256')
            .update(`${routeName}|${trainId}|${cls}|${minuteIndex}|${idx}`)
            .digest();
        const val = hash.readUInt32BE(0) % 7;
        seatsByClass[cls] = val + 2; // 2 to 8 seats
    });

    return seatsByClass;
}

function getCatalogPayload() {
    const catalog = {};
    for (const [routeName, routeObj] of Object.entries(ROUTES_DATA)) {
        catalog[routeName] = {
            fromStation: routeObj.fromStation,
            toStation: routeObj.toStation,
            trains: routeObj.trains.map(train => {
                const fareKeys = Object.keys(train.fares);
                return {
                    ...train,
                    fromStation: routeObj.fromStation,
                    toStation: routeObj.toStation,
                    seatsByClass: getSeatCountsPerMinute(routeName, train.id, fareKeys)
                };
            })
        };
    }
    return catalog;
}

function formatIssueDateTime(dateObj) {
    const pad = n => String(n).padStart(2, '0');
    const dd = pad(dateObj.getDate());
    const mm = pad(dateObj.getMonth() + 1);
    const yyyy = dateObj.getFullYear();
    const hh = pad(dateObj.getHours());
    const min = pad(dateObj.getMinutes());
    return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

app.get('/api/catalog', (req, res) => {
    res.json({
        routes: Object.keys(ROUTES_DATA),
        catalog: getCatalogPayload(),
        serverTime: new Date().toISOString()
    });
});

app.post('/api/issue-ticket', (req, res) => {
    const {
        route,
        trainId,
        journeyDate,
        seatClass,
        seatCount,
        passengerName,
        passengerPhone,
        paymentMethod,
        transactionId
    } = req.body || {};

    const routeObj = ROUTES_DATA[route];
    const train = routeObj ? routeObj.trains.find(t => t.id === trainId) : null;

    if (!routeObj || !train) {
        return res.status(400).json({ ok: false, error: 'Invalid route or train selection.' });
    }

    const parsedSeats = Number(seatCount);
    if (!Number.isInteger(parsedSeats) || parsedSeats < 1 || parsedSeats > 8) {
        return res.status(400).json({ ok: false, error: 'Invalid seat count.' });
    }

    const unitFare = train.fares[seatClass];
    if (!unitFare) {
        return res.status(400).json({ ok: false, error: 'Invalid seat class.' });
    }

    if (!passengerName || !passengerPhone || !paymentMethod || !transactionId) {
        return res.status(400).json({ ok: false, error: 'সব তথ্য সঠিকভাবে পূরণ করুন।' });
    }

    const coaches = ['KA', 'KHA', 'GA', 'GHA', 'CHA'];
    const chosenCoach = coaches[freshRandomInt(0, coaches.length - 1)];
    const startSeatNum = freshRandomInt(1, 35);
    const assignedSeats = [];
    for (let i = 0; i < parsedSeats; i++) {
        assignedSeats.push(`${chosenCoach}-${startSeatNum + i}`);
    }

    // Fresh random 10-digit Identification Number & PNR every time
    const identificationNumber = String(freshRandomInt(1000000000, 9999999999));
    const pnrChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let pnrRandom = '';
    for (let i = 0; i < 6; i++) {
        pnrRandom += pnrChars[freshRandomInt(0, pnrChars.length - 1)];
    }
    const pnrNumber = `PNR${pnrRandom}${freshRandomInt(10, 99)}`;

    const totalFare = unitFare * parsedSeats;
    const now = new Date();
    const issueDateTime = formatIssueDateTime(now);
    const journeyDateTime = `${journeyDate} ${train.departure}`;

    const cleanName = passengerName.trim();
    const cleanPhone = passengerPhone.trim();
    const cleanTrx = transactionId.trim().toUpperCase();

    const qrText = [
        `BD RAILWAY E-TICKET`,
        `PNR: ${pnrNumber}`,
        `NID/ID: ${identificationNumber}`,
        `Passenger: ${cleanName}`,
        `Phone: ${cleanPhone}`,
        `Train: ${train.name}`,
        `Route: ${routeObj.fromStation} -> ${routeObj.toStation}`,
        `Journey: ${journeyDateTime}`,
        `Class/Seats: ${seatClass} (${assignedSeats.join(', ')})`,
        `Total Fare: BDT ${totalFare}`,
        `TrxID: ${cleanTrx} (${paymentMethod})`
    ].join(' | ');

    res.json({
        ok: true,
        ticket: {
            issueDateTime,
            journeyDateTime,
            trainName: train.name,
            fromStation: routeObj.fromStation,
            toStation: routeObj.toStation,
            className: seatClass,
            coachAndSeats: `${chosenCoach} / ${assignedSeats.join(', ')}`,
            noOfSeats: parsedSeats,
            noOfAdult: parsedSeats,
            noOfChild: 0,
            fare: totalFare,
            vat: 0,
            serviceCharge: 0,
            totalFare,
            passengerName: cleanName,
            identificationNumber,
            mobileNumber: cleanPhone,
            pnrNumber,
            paymentMethod,
            transactionId: cleanTrx,
            qrText
        }
    });
});

io.on('connection', (socket) => {
    socket.emit('catalog_update', getCatalogPayload());

    const syncInterval = setInterval(() => {
        socket.emit('catalog_update', getCatalogPayload());
    }, 15000);

    socket.on('disconnect', () => {
        clearInterval(syncInterval);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Ticket Desk Server running on http://localhost:${PORT}`);
});