const express = require('express');
const http = require('http');
const path = require('path');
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

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

const ROUTES_DATA = {
    "Dhaka to Cox's Bazar": [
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
    ],
    "Cox's Bazar to Dhaka": [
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
    ],
    "Dhaka to Chittagong": [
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
    ],
    "Dhaka to Sylhet": [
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
    ],
    "Dhaka to Parbatipur": [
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
};

function seededRandom(seedStr) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seedStr.length; i++) {
        h ^= seedStr.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
}

function getSeatCountsForSixHourBlock(routeName, trainId, fareKeys) {
    const blockIndex = Math.floor(Date.now() / SIX_HOURS_MS);
    const nextBlockTime = (blockIndex + 1) * SIX_HOURS_MS;
    const seatsByClass = {};

    fareKeys.forEach((cls, idx) => {
        const rnd = seededRandom(`${routeName}|${trainId}|${cls}|${blockIndex}|${idx}`);
        seatsByClass[cls] = Math.floor(rnd * 7) + 2; // 2 to 8 seats
    });

    return {
        blockIndex,
        nextChangeAt: new Date(nextBlockTime).toISOString(),
        seatsByClass
    };
}

function getCatalogPayload() {
    const catalog = {};
    for (const [routeName, trains] of Object.entries(ROUTES_DATA)) {
        catalog[routeName] = trains.map(train => {
            const fareKeys = Object.keys(train.fares);
            const seatInfo = getSeatCountsForSixHourBlock(routeName, train.id, fareKeys);
            return {
                ...train,
                seatsByClass: seatInfo.seatsByClass,
                nextChangeAt: seatInfo.nextChangeAt
            };
        });
    }
    return catalog;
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

    const trains = ROUTES_DATA[route] || [];
    const train = trains.find(t => t.id === trainId);

    if (!train) {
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
        return res.status(400).json({ ok: false, error: 'All passenger and payment fields are required.' });
    }

    const coaches = ['KA', 'KHA', 'GA', 'GHA'];
    const chosenCoach = coaches[Math.floor(Math.random() * coaches.length)];
    const startSeatNum = Math.floor(Math.random() * 40) + 1;
    const assignedSeats = [];
    for (let i = 0; i < parsedSeats; i++) {
        assignedSeats.push(`${chosenCoach}-${startSeatNum + i}`);
    }

    const ticketCode = `BR-${Math.floor(10000000 + Math.random() * 90000000)}`;
    const pnrCode = `PNR${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    res.json({
        ok: true,
        ticket: {
            ticketCode,
            pnrCode,
            issuedAt: new Date().toLocaleString('en-BD'),
            route,
            trainName: train.name,
            departure: train.departure,
            arrival: train.arrival,
            journeyDate,
            seatClass,
            seatCount: parsedSeats,
            assignedSeats,
            unitFare,
            totalFare: unitFare * parsedSeats,
            passengerName: passengerName.trim(),
            passengerPhone: passengerPhone.trim(),
            paymentMethod,
            transactionId: transactionId.trim().toUpperCase(),
            status: 'PAID / CONFIRMED'
        }
    });
});

io.on('connection', (socket) => {
    socket.emit('catalog_update', getCatalogPayload());

    const syncInterval = setInterval(() => {
        socket.emit('catalog_update', getCatalogPayload());
    }, 60000);

    socket.on('disconnect', () => {
        clearInterval(syncInterval);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Ticket Desk Server running on http://localhost:${PORT}`);
});