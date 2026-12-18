// Community endpoints for the e2e mock API, following the NestJS contract (communities.controller.ts):
// who sees what (public / private, member / manager), the info page, members, join requests, and edits.
// Used by community.e2e.mjs; state is per process and reset with resetCommunities().

const OWNED = "11111111-1111-4111-8111-111111111111";
const PRIVATE_OTHER = "22222222-2222-4222-8222-222222222222";
export const COMMUNITY_IDS = { owned: OWNED, privateOther: PRIVATE_OTHER };

const NAMES = ["Aarav Singh", "Bina Kumari", "Chetan Raj", "Divya Sinha", "Esha Jha", "Farhan Ali", "Gita Devi", "Harsh Mishra", "Isha Roy", "Jai Prakash", "Kavya Rani", "Lalit Yadav"];
const day = (n) => new Date(Date.UTC(2026, 10, 1 + n)).toISOString();

export const community = { state: null, calls: [] };

export function resetCommunities() {
  const members = new Map([
    ["u-captain", { role: "OWNER", account: "TEAM_CAPTAIN", name: "Kiran Captain", joinedAt: day(0) }],
    ["u-runner", { role: "MEMBER", account: "RUNNER", name: "Neha Runner", joinedAt: day(1) }],
    ...NAMES.map((name, i) => [`m-${i}`, { role: i === 0 ? "ADMIN" : "MEMBER", account: "RUNNER", name, joinedAt: day(2 + i) }]),
  ]);
  const others = [
    ["Patna Pacers", "Patna Pacers Club", "Patna", "Tempo runs every Thursday evening along Marine Drive, all paces welcome."],
    ["Nalanda School Runners", "Nalanda Public School", "Nalanda", "Students and teachers training together for the 5K and 10K."],
    ["Bodh Gaya Striders", "Bodh Gaya Striders", "Gaya", "Sunrise runs around the temple town with a long run on Sundays."],
    ["TechCorp Run Club", "TechCorp India Pvt Ltd", "Patna", "Colleagues running together before work; beginners get a couch-to-5K plan."],
    ["Muzaffarpur Milers", "Muzaffarpur Milers", "Muzaffarpur", "Track sessions and hill repeats for runners chasing a half marathon PB."],
  ].map(([name, clubName, city, description], i) => ({
    id: `3333333${i}-3333-4333-8333-33333333333${i}`, name, clubName, city, description, focus: i % 2 ? "Half marathon" : null,
    visibility: "PUBLIC", adminsOnlyPost: i === 3, maxMembers: 100, memberCount: 20 + i * 17, frozen: false, createdAt: day(i), ownerName: "Someone Else", members: new Map(), requests: new Map(),
  }));
  community.state = {
    list: [
      {
        id: OWNED, name: "Rajgir Road Runners", clubName: "Rajgir Road Runners Club", city: "Rajgir", focus: "Weekend long runs",
        ground: { name: "Rajgir Sports Complex", area: "Near Venu Van gate", mapUrl: "https://maps.app.goo.gl/rajgir", schedule: "Sun 6:00 AM", meetingNote: "Main gate" },
        description: "Weekend long runs on the Rajgir hills, race-day pacing and support for everyone in our club.\nNew runners welcome!",
        visibility: "PUBLIC", adminsOnlyPost: false, maxMembers: 100, frozen: false, createdAt: day(0), ownerName: "Kiran Captain", ownerId: "u-captain",
        members, requests: new Map([["r-1", { userId: "u-asker", name: "Tara Outsider", role: "RUNNER", note: "I run 10K every weekend in Patna and would love to join the long runs.", createdAt: day(20) }], ["r-2", { userId: "u-asker2", name: "Vikram Nair", role: "RUNNER", note: null, createdAt: day(21) }]]),
        limitAppeal: { status: "NONE", requested: null, reason: null, submittedAt: null, decidedAt: null },
      },
      { id: PRIVATE_OTHER, name: "Secret School Squad", clubName: "Hidden School", city: "Patna", focus: null, description: "Private community of a school.", visibility: "PRIVATE", adminsOnlyPost: false, maxMembers: 100, memberCount: 30, frozen: false, createdAt: day(3), ownerName: "Other Owner", members: new Map(), requests: new Map() },
      ...others,
    ],
  };
  community.quota = { max: 5, appeal: { status: "NONE", requested: null, reason: null, submittedAt: null, decidedAt: null, note: null } };
  // The captain's own registered runners (the member picker on the create page).
  community.roster = [
    { id: "r-a", name: "Anil Kumar", email: "anil@example.com", registrationNumber: "RM27-10K-0001", distance: "10K" },
    { id: "r-b", name: "Bela Sharma", email: "bela@example.com", registrationNumber: "RM27-5K-0002", distance: "5K" },
    { id: "r-c", name: "Chirag Verma", email: "chirag@example.com", registrationNumber: null, distance: null },
  ];
  community.calls = [];
}
resetCommunities();

const count = (c) => (c.members.size || c.memberCount || 0);

function view(c, userId) {
  const m = c.members.get(userId);
  const req = [...c.requests.values()].find((r) => r.userId === userId);
  const myRole = m?.role ?? null;
  const manager = myRole === "OWNER" || myRole === "ADMIN";
  return {
    id: c.id, name: c.name, description: c.description, city: c.city, focus: c.focus, clubName: c.clubName,
    ground: c.ground ? { id: `gr-${c.id}`, name: c.ground.name, area: c.ground.area ?? null, mapUrl: c.ground.mapUrl ?? null, schedule: c.ground.schedule ?? null, meetingNote: c.ground.meetingNote ?? null } : null,
    visibility: c.visibility, memberCount: count(c), maxMembers: c.maxMembers, isFull: count(c) >= c.maxMembers, frozen: c.frozen,
    myStatus: myRole === "OWNER" ? "OWNER" : myRole ? "MEMBER" : req ? "PENDING" : "NONE",
    myRole, adminsOnlyPost: c.adminsOnlyPost, createdAt: c.createdAt,
    channelId: myRole ? `ch-${c.id}` : null,
    frozenReason: myRole === "OWNER" ? null : null,
    limitAppeal: myRole === "OWNER" ? c.limitAppeal : null,
    pendingRequests: manager ? c.requests.size : 0,
  };
}

const visibleTo = (c, userId) => c.visibility === "PUBLIC" || c.members.has(userId);

/** Extra signed-in routes for startMockApi({ routes }). */
export function communityRoutes({ req, path, body, user, send }) {
  if (!path.startsWith("/communities")) return false;
  const uid = user.id;
  const list = community.state.list;
  community.calls.push({ method: req.method, path, body, uid });

  if (path === "/communities" && req.method === "GET") {
    send(200, { communities: list.filter((c) => visibleTo(c, uid)).map((c) => view(c, uid)), page: 1, hasMore: false });
    return true;
  }
  if (path === "/communities/roster") {
    send(200, community.roster);
    return true;
  }
  if (path === "/communities/quota" || path === "/communities/quota/appeal") {
    const q = community.quota;
    if (path.endsWith("/appeal") && req.method === "POST") q.appeal = { status: "PENDING", requested: body.requested, reason: body.reason, submittedAt: day(30), decidedAt: null, note: null };
    if (path.endsWith("/appeal") && req.method === "PATCH") Object.assign(q.appeal, { requested: body.requested, reason: body.reason });
    if (path.endsWith("/appeal") && req.method === "DELETE") q.appeal = { status: "NONE", requested: null, reason: null, submittedAt: null, decidedAt: null, note: null };
    const used = list.filter((c) => c.members.get(uid)?.role === "OWNER").length;
    send(200, { max: q.max, used, remaining: Math.max(q.max - used, 0), appeal: q.appeal });
    return true;
  }
  if (path === "/communities/mine") {
    send(200, list.filter((c) => c.members.has(uid)).map((c) => view(c, uid)));
    return true;
  }
  const m = path.match(/^\/communities\/([^/]+)(?:\/(members|join-requests)(?:\/([^/]+))?)?$/);
  const c = m && list.find((x) => x.id === m[1]);
  if (!c || !visibleTo(c, uid)) {
    send(404, { statusCode: 404, message: "Community not found." });
    return true;
  }
  const me = c.members.get(uid);
  const manager = me?.role === "OWNER" || me?.role === "ADMIN";
  if (!m[2] && req.method === "GET") {
    const admins = [...c.members.values()].filter((x) => x.role === "ADMIN").length;
    send(200, { ...view(c, uid), ownerName: c.ownerName, adminCount: admins });
    return true;
  }
  if (!m[2] && req.method === "PATCH") {
    if (!manager) return send(404, { statusCode: 404, message: "Community not found." }), true;
    if ((body.visibility !== undefined || body.adminsOnlyPost !== undefined) && me.role !== "OWNER") {
      return send(403, { statusCode: 403, message: "Only the owner can change who can join or who can send messages." }), true;
    }
    Object.assign(c, body);
    send(200, view(c, uid));
    return true;
  }
  if (m[2] === "members" && !m[3] && req.method === "GET") {
    if (!me) return send(404, { statusCode: 404, message: "Community not found." }), true;
    const rank = { OWNER: 0, ADMIN: 1, MEMBER: 2 };
    send(200, [...c.members].map(([id, x]) => ({ id, name: x.name, role: x.account, memberRole: x.role, isOwner: x.role === "OWNER", joinedAt: x.joinedAt })).sort((a, b) => rank[a.memberRole] - rank[b.memberRole]));
    return true;
  }
  if (m[2] === "members" && m[3] && req.method === "PATCH") {
    if (me?.role !== "OWNER") return send(404, { statusCode: 404, message: "Community not found." }), true;
    const target = c.members.get(m[3]);
    target.role = body.role;
    send(200, { id: m[3], name: target.name, role: target.account, memberRole: target.role, isOwner: false, joinedAt: target.joinedAt });
    return true;
  }
  if (m[2] === "join-requests" && req.method === "GET") {
    if (!manager) return send(404, { statusCode: 404, message: "Community not found." }), true;
    send(200, [...c.requests].map(([id, r]) => ({ id, note: r.note, createdAt: r.createdAt, person: { id: r.userId, name: r.name, role: r.role } })));
    return true;
  }
  send(404, { statusCode: 404, message: `mock: ${req.method} ${path} not implemented` });
  return true;
}
