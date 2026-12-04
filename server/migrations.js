const { db } = require("./db");

function runMigrations() {
  db.prepare(
    `CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cloudId TEXT UNIQUE,
      customerId TEXT,
      firstName TEXT NOT NULL DEFAULT '',
      lastName TEXT DEFAULT '',
      email TEXT NOT NULL,
      mobile TEXT DEFAULT '',
      organization TEXT DEFAULT '',
      designation TEXT DEFAULT '',
      avatarUrl TEXT DEFAULT 'https://cdn.vosmos.live/VEP/assests/dummy.png',
      roleId TEXT,
      eventId TEXT,
      campaignSource TEXT,
      amount REAL DEFAULT 0,
      paymentStatus TEXT DEFAULT 'Pending',
      type TEXT DEFAULT 'attendee',
      appType TEXT,
      isCheckedIn INTEGER DEFAULT 0,
      checkedInTime TEXT,
      isActive INTEGER DEFAULT 1,
      isLoginAllowed INTEGER DEFAULT 0,
      moderator INTEGER DEFAULT 0,
      attend INTEGER DEFAULT 0,
      primeMember INTEGER DEFAULT 0,
      termsAndCondn INTEGER DEFAULT 0,
      isPrintClicked INTEGER DEFAULT 0,
      areaOfInterest TEXT DEFAULT '[]',
      customfields TEXT,
      timestamp TEXT NOT NULL,
      UNIQUE(email, eventId)
    )`,
  ).run();

  // Rename old snake_case columns to camelCase (for existing databases)
  const existingColumns = db
    .prepare("PRAGMA table_info(registrations)")
    .all()
    .map((c) => c.name);

  const renames = [
    ["cloud_id", "cloudId"],
    ["customer_id", "customerId"],
    ["first_name", "firstName"],
    ["last_name", "lastName"],
    ["avatar_url", "avatarUrl"],
    ["role_id", "roleId"],
    ["event_id", "eventId"],
    ["campaign_source", "campaignSource"],
    ["payment_status", "paymentStatus"],
    ["app_type", "appType"],
    ["is_checked_in", "isCheckedIn"],
    ["isCheckedIned_in", "isCheckedIn"], // fix previous typo if present
    ["checked_in_time", "checkedInTime"],
    ["is_active", "isActive"],
    ["is_login_allowed", "isLoginAllowed"],
    ["prime_member", "primeMember"],
    ["terms_and_condn", "termsAndCondn"],
    ["is_print_clicked", "isPrintClicked"],
    ["area_of_interest", "areaOfInterest"],
  ];

  for (const [oldName, newName] of renames) {
    if (existingColumns.includes(oldName) && !existingColumns.includes(newName)) {
      db.prepare(
        `ALTER TABLE registrations RENAME COLUMN ${oldName} TO ${newName}`,
      ).run();
    }
  }

  // Re-fetch after renames
  const updatedColumns = db
    .prepare("PRAGMA table_info(registrations)")
    .all()
    .map((c) => c.name);

  // Add any missing columns to existing databases
  const columnsToAdd = [
    ["customerId", "TEXT"],
    ["firstName", "TEXT DEFAULT ''"],
    ["lastName", "TEXT DEFAULT ''"],
    ["mobile", "TEXT DEFAULT ''"],
    ["organization", "TEXT DEFAULT ''"],
    ["designation", "TEXT DEFAULT ''"],
    ["avatarUrl", `TEXT DEFAULT 'https://cdn.vosmos.live/VEP/assests/dummy.png'`],
    ["roleId", "TEXT"],
    ["eventId", "TEXT"],
    ["campaignSource", "TEXT"],
    ["amount", "REAL DEFAULT 0"],
    ["paymentStatus", "TEXT DEFAULT 'Pending'"],
    ["type", "TEXT DEFAULT 'attendee'"],
    ["appType", "TEXT"],
    ["isCheckedIn", "INTEGER DEFAULT 0"],
    ["checkedInTime", "TEXT"],
    ["isActive", "INTEGER DEFAULT 1"],
    ["isLoginAllowed", "INTEGER DEFAULT 0"],
    ["moderator", "INTEGER DEFAULT 0"],
    ["attend", "INTEGER DEFAULT 0"],
    ["primeMember", "INTEGER DEFAULT 0"],
    ["termsAndCondn", "INTEGER DEFAULT 0"],
    ["isPrintClicked", "INTEGER DEFAULT 0"],
    ["areaOfInterest", "TEXT DEFAULT '[]'"],
    ["customfields", "TEXT"],
    // Other fields the registration form sent (countryCode, utmParams, custom questions…),
    // kept as they came: a flat JSON object, pushed to the cloud as top-level fields
    ["extraFields", "TEXT"],
  ];

  for (const [col, def] of columnsToAdd) {
    if (!updatedColumns.includes(col)) {
      db.prepare(`ALTER TABLE registrations ADD COLUMN ${col} ${def}`).run();
    }
  }

  // Migrate email UNIQUE (global) → UNIQUE(email, eventId)
  // Detect by checking if a standalone unique index on email exists
  {
    const indexes = db.prepare("PRAGMA index_list(registrations)").all();
    const hasGlobalEmailUnique = indexes.some((idx) => {
      if (!idx.unique) return false;
      const cols = db.prepare(`PRAGMA index_info(${idx.name})`).all().map((c) => c.name);
      return cols.length === 1 && cols[0] === "email";
    });

    if (hasGlobalEmailUnique) {
      db.transaction(() => {
        db.prepare(`CREATE TABLE registrations_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cloudId TEXT UNIQUE,
          customerId TEXT,
          firstName TEXT NOT NULL DEFAULT '',
          lastName TEXT DEFAULT '',
          email TEXT NOT NULL,
          mobile TEXT DEFAULT '',
          organization TEXT DEFAULT '',
          designation TEXT DEFAULT '',
          avatarUrl TEXT DEFAULT 'https://cdn.vosmos.live/VEP/assests/dummy.png',
          roleId TEXT,
          eventId TEXT,
          campaignSource TEXT,
          amount REAL DEFAULT 0,
          paymentStatus TEXT DEFAULT 'Pending',
          type TEXT DEFAULT 'attendee',
          appType TEXT,
          isCheckedIn INTEGER DEFAULT 0,
          checkedInTime TEXT,
          isActive INTEGER DEFAULT 1,
          isLoginAllowed INTEGER DEFAULT 0,
          moderator INTEGER DEFAULT 0,
          attend INTEGER DEFAULT 0,
          primeMember INTEGER DEFAULT 0,
          termsAndCondn INTEGER DEFAULT 0,
          isPrintClicked INTEGER DEFAULT 0,
          areaOfInterest TEXT DEFAULT '[]',
          customfields TEXT,
          timestamp TEXT NOT NULL,
          UNIQUE(email, eventId)
        )`).run();
        db.prepare(`INSERT OR IGNORE INTO registrations_new SELECT * FROM registrations`).run();
        db.prepare(`DROP TABLE registrations`).run();
        db.prepare(`ALTER TABLE registrations_new RENAME TO registrations`).run();
      })();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS sync_state (
      eventId TEXT PRIMARY KEY,
      last_sync TEXT
    )`,
  ).run();

  // Migrate old sync_state to eventId-keyed schema with PRIMARY KEY
  {
    const cols = db.prepare("PRAGMA table_info(sync_state)").all();
    const hasIdCol = cols.some((c) => c.name === "id");
    const eventIdCol = cols.find((c) => c.name === "eventId");
    const eventIdIsPK = eventIdCol?.pk > 0;

    if (hasIdCol || (eventIdCol && !eventIdIsPK)) {
      // Old schema — recreate with eventId as PRIMARY KEY, preserve last_sync
      const oldRow = db.prepare(`SELECT last_sync FROM sync_state LIMIT 1`).get();
      db.transaction(() => {
        db.prepare(`DROP TABLE sync_state`).run();
        db.prepare(`CREATE TABLE sync_state (eventId TEXT PRIMARY KEY, last_sync TEXT)`).run();
        if (oldRow?.last_sync) {
          db.prepare(`INSERT INTO sync_state (eventId, last_sync) VALUES ('', ?)`).run(oldRow.last_sync);
        }
      })();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT,
      payload TEXT,
      eventId TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      created_at TEXT
    )`,
  ).run();

  // Migrate sync_queue: add eventId column if missing
  {
    const cols = db.prepare("PRAGMA table_info(sync_queue)").all().map((c) => c.name);
    if (!cols.includes("eventId")) {
      db.prepare(`ALTER TABLE sync_queue ADD COLUMN eventId TEXT DEFAULT ''`).run();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS attendee_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cloud_id TEXT,
      event_id TEXT,
      name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      can_be_deleted INTEGER DEFAULT 1,
      created_at TEXT,
      updated_at TEXT,
      UNIQUE(cloud_id, event_id)
    )`,
  ).run();

  // Migrate attendee_types: if global cloud_id UNIQUE exists, recreate with composite key
  {
    const atIndexes = db.prepare("PRAGMA index_list(attendee_types)").all();
    const hasGlobalCloudIdUnique = atIndexes.some((idx) => {
      if (!idx.unique) return false;
      const cols = db.prepare(`PRAGMA index_info(${idx.name})`).all().map((c) => c.name);
      return cols.length === 1 && cols[0] === "cloud_id";
    });
    if (hasGlobalCloudIdUnique) {
      db.transaction(() => {
        db.prepare(`CREATE TABLE attendee_types_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cloud_id TEXT,
          event_id TEXT,
          name TEXT NOT NULL,
          display_name TEXT NOT NULL,
          is_active INTEGER DEFAULT 1,
          can_be_deleted INTEGER DEFAULT 1,
          created_at TEXT,
          updated_at TEXT,
          UNIQUE(cloud_id, event_id)
        )`).run();
        db.prepare(`INSERT OR IGNORE INTO attendee_types_new SELECT * FROM attendee_types`).run();
        db.prepare(`DROP TABLE attendee_types`).run();
        db.prepare(`ALTER TABLE attendee_types_new RENAME TO attendee_types`).run();
      })();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )`,
  ).run();

  db.prepare(
    `CREATE TABLE IF NOT EXISTS push_pending (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL,
      eventId TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(registration_id, eventId)
    )`,
  ).run();

  // Migrate old push_pending: add eventId column if missing
  {
    const cols = db.prepare("PRAGMA table_info(push_pending)").all().map((c) => c.name);
    if (!cols.includes("eventId")) {
      db.prepare(`ALTER TABLE push_pending ADD COLUMN eventId TEXT NOT NULL DEFAULT ''`).run();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS badge_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cloud_id TEXT,
      event_id TEXT,
      name TEXT,
      type TEXT,
      width INTEGER DEFAULT 320,
      height INTEGER DEFAULT 450,
      bg_img TEXT DEFAULT '',
      font_family TEXT DEFAULT 'Arial',
      elements TEXT DEFAULT '[]',
      created_at TEXT,
      updated_at TEXT,
      UNIQUE(cloud_id, event_id)
    )`,
  ).run();

  // Add color column to attendee_types if missing
  {
    const cols = db.prepare("PRAGMA table_info(attendee_types)").all().map((c) => c.name);
    if (!cols.includes("color")) {
      db.prepare(`ALTER TABLE attendee_types ADD COLUMN color TEXT`).run();
    }
    if (!cols.includes("color_name")) {
      db.prepare(`ALTER TABLE attendee_types ADD COLUMN color_name TEXT`).run();
    }
  }

  // Add alignment column to badge_templates if missing
  {
    const cols = db.prepare("PRAGMA table_info(badge_templates)").all().map((c) => c.name);
    if (!cols.includes("alignment")) {
      db.prepare(`ALTER TABLE badge_templates ADD COLUMN alignment TEXT DEFAULT 'center'`).run();
      // Set the first 3 rows to left / center / right for local testing
      const rows = db.prepare(`SELECT id FROM badge_templates ORDER BY id ASC LIMIT 3`).all();
      const alignments = ["left", "center", "right"];
      rows.forEach((row, i) => {
        db.prepare(`UPDATE badge_templates SET alignment = ? WHERE id = ?`).run(alignments[i], row.id);
      });
    }
  }

  // Migrate badge_templates: if global cloud_id UNIQUE exists, recreate with composite key
  {
    const btIndexes = db.prepare("PRAGMA index_list(badge_templates)").all();
    const hasGlobalCloudIdUnique = btIndexes.some((idx) => {
      if (!idx.unique) return false;
      const cols = db.prepare(`PRAGMA index_info(${idx.name})`).all().map((c) => c.name);
      return cols.length === 1 && cols[0] === "cloud_id";
    });
    if (hasGlobalCloudIdUnique) {
      db.transaction(() => {
        db.prepare(`CREATE TABLE badge_templates_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cloud_id TEXT,
          event_id TEXT,
          name TEXT,
          type TEXT,
          width INTEGER DEFAULT 320,
          height INTEGER DEFAULT 450,
          bg_img TEXT DEFAULT '',
          font_family TEXT DEFAULT 'Arial',
          elements TEXT DEFAULT '[]',
          created_at TEXT,
          updated_at TEXT,
          UNIQUE(cloud_id, event_id)
        )`).run();
        db.prepare(`INSERT OR IGNORE INTO badge_templates_new SELECT * FROM badge_templates`).run();
        db.prepare(`DROP TABLE badge_templates`).run();
        db.prepare(`ALTER TABLE badge_templates_new RENAME TO badge_templates`).run();
      })();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS registration_forms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cloud_id TEXT,
      event_id TEXT,
      attendee_type_name TEXT NOT NULL,
      type TEXT DEFAULT 'type1',
      is_registration_page_required INTEGER DEFAULT 1,
      no_registration_email INTEGER DEFAULT 0,
      no_email_for_event INTEGER DEFAULT 0,
      page_section TEXT DEFAULT '[]',
      is_enable_before INTEGER DEFAULT 0,
      confirmation_pass_required INTEGER DEFAULT 0,
      custom_fields TEXT DEFAULT '[]',
      attendee_types TEXT DEFAULT '[]',
      created_at TEXT,
      updated_at TEXT,
      UNIQUE(cloud_id, event_id)
    )`,
  ).run();

  // Migrate registration_forms: if global cloud_id UNIQUE exists, recreate with composite key
  {
    const rfIndexes = db.prepare("PRAGMA index_list(registration_forms)").all();
    const hasGlobalCloudIdUnique = rfIndexes.some((idx) => {
      if (!idx.unique) return false;
      const cols = db.prepare(`PRAGMA index_info(${idx.name})`).all().map((c) => c.name);
      return cols.length === 1 && cols[0] === "cloud_id";
    });
    if (hasGlobalCloudIdUnique) {
      db.transaction(() => {
        db.prepare(`CREATE TABLE registration_forms_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cloud_id TEXT,
          event_id TEXT,
          attendee_type_name TEXT NOT NULL,
          type TEXT DEFAULT 'type1',
          is_registration_page_required INTEGER DEFAULT 1,
          no_registration_email INTEGER DEFAULT 0,
          no_email_for_event INTEGER DEFAULT 0,
          page_section TEXT DEFAULT '[]',
          is_enable_before INTEGER DEFAULT 0,
          confirmation_pass_required INTEGER DEFAULT 0,
          custom_fields TEXT DEFAULT '[]',
          attendee_types TEXT DEFAULT '[]',
          created_at TEXT,
          updated_at TEXT,
          UNIQUE(cloud_id, event_id)
        )`).run();
        db.prepare(`INSERT OR IGNORE INTO registration_forms_new SELECT * FROM registration_forms`).run();
        db.prepare(`DROP TABLE registration_forms`).run();
        db.prepare(`ALTER TABLE registration_forms_new RENAME TO registration_forms`).run();
      })();
    }
  }

  db.prepare(
    `CREATE TABLE IF NOT EXISTS sdk_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sdk_cloud_path TEXT NOT NULL,
      sdk_local_path TEXT DEFAULT '',
      type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  ).run();

  // Giveaways — stock pulled from cloud; assignments are kept locally so they
  // work offline and are pushed through giveaway_ops.
  db.prepare(
    `CREATE TABLE IF NOT EXISTS giveaways (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cloud_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      total_quantity INTEGER NOT NULL DEFAULT 0,
      created_at TEXT,
      updated_at TEXT,
      UNIQUE(cloud_id, event_id)
    )`,
  ).run();

  // Who has which giveaway. email (lowercase) is the stable key: local registration
  // ids change when a cloud pull replaces the row. attendee_cloud_id covers cloud
  // assignments whose attendee is not in the local registrations yet.
  db.prepare(
    `CREATE TABLE IF NOT EXISTS giveaway_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      giveaway_id TEXT NOT NULL,
      email TEXT,
      attendee_cloud_id TEXT,
      assigned_at TEXT
    )`,
  ).run();
  db.prepare(
    `CREATE INDEX IF NOT EXISTS idx_giveaway_assignments_lookup
       ON giveaway_assignments (event_id, giveaway_id, email)`,
  ).run();

  // Assign / revert actions waiting to be pushed. At most one pending op per
  // (giveaway, email): an opposite action cancels the pending one.
  db.prepare(
    `CREATE TABLE IF NOT EXISTS giveaway_ops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      giveaway_id TEXT NOT NULL,
      email TEXT NOT NULL,
      action TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      error TEXT,
      created_at TEXT NOT NULL
    )`,
  ).run();

  // Heading / subheading shown above each registration form. Local only: never
  // pushed to cloud, and kept apart from registration_forms so a pull does not wipe it.
  db.prepare(
    `CREATE TABLE IF NOT EXISTS form_headings (
      event_id TEXT NOT NULL,
      type TEXT NOT NULL,
      heading TEXT NOT NULL DEFAULT '',
      subheading TEXT NOT NULL DEFAULT '',
      css_urls TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (event_id, type)
    )`,
  ).run();
  {
    const cols = db.prepare("PRAGMA table_info(form_headings)").all().map((c) => c.name);
    if (!cols.includes("css_urls")) {
      db.prepare(`ALTER TABLE form_headings ADD COLUMN css_urls TEXT NOT NULL DEFAULT '[]'`).run();
    }
  }

  // Badge template fields set in the cloud admin: print layout (paper size, position,
  // margins) and the lanyard shown in the "Printing…" popup
  {
    const cols = db.prepare("PRAGMA table_info(badge_templates)").all().map((c) => c.name);
    for (const [col, def] of [
      ["print_settings", "TEXT"],
      ["lanyard_img", "TEXT"],
      ["lanyard_color", "TEXT"],
      ["lanyard_color_name", "TEXT"],
    ]) {
      if (!cols.includes(col)) db.prepare(`ALTER TABLE badge_templates ADD COLUMN ${col} ${def}`).run();
    }
  }

  // New form builder fields (formBuilderFields) of each registration form, used by widget.js
  {
    const cols = db.prepare("PRAGMA table_info(registration_forms)").all().map((c) => c.name);
    if (!cols.includes("form_builder_fields")) {
      db.prepare(`ALTER TABLE registration_forms ADD COLUMN form_builder_fields TEXT DEFAULT '[]'`).run();
    }
  }

  // Badge QR value on cloud-printed badges (e.g. "GAI-00001"). Per event and not
  // unique: the cloud has duplicates. Stored uppercase; NULL for desktop walk-ins.
  {
    const cols = db.prepare("PRAGMA table_info(registrations)").all().map((c) => c.name);
    if (!cols.includes("uniqueUserId")) {
      db.prepare(`ALTER TABLE registrations ADD COLUMN uniqueUserId TEXT`).run();
    }
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_registrations_unique_user_id ON registrations (eventId, uniqueUserId)`,
    ).run();
  }

  // ── Lead capture (booths / rooms) ─────────────────────────────────────────
  // Ported from the diy-ui api (CapturePoint, AgendaSession, CaptureVisit, BoothLead,
  // LeadLink). Ids are 24-hex, made here or pulled from the cloud, so a record has the
  // same _id on both sides. Times are ISO strings (toISOString), so they sort as text.
  // Attendees are keyed by lowercase email (stable across cloud pulls, like giveaways);
  // attendee_cloud_id is the cloud Attendee _id when known. sync_state: dirty = changed
  // here since the last push, synced = matches the cloud.
  db.prepare(
    `CREATE TABLE IF NOT EXISTS lead_points (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      exhibitor_name TEXT NOT NULL DEFAULT '',
      capacity INTEGER,
      scan_token TEXT UNIQUE,
      token_expires_at TEXT,
      screen TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'dirty'
    )`,
  ).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_lead_points_event ON lead_points (event_id, type)`).run();

  db.prepare(
    `CREATE TABLE IF NOT EXISTS lead_sessions (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      title TEXT NOT NULL,
      speaker TEXT NOT NULL DEFAULT '',
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      actual_start_time TEXT,
      actual_end_time TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'dirty'
    )`,
  ).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_lead_sessions_room ON lead_sessions (room_id, start_time)`).run();

  db.prepare(
    `CREATE TABLE IF NOT EXISTS lead_visits (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      point_id TEXT NOT NULL,
      attendee_email TEXT,
      attendee_cloud_id TEXT,
      type TEXT NOT NULL,
      in_time TEXT NOT NULL,
      out_time TEXT,
      status TEXT,
      out_reason TEXT,
      is_exit_estimated INTEGER NOT NULL DEFAULT 0,
      auto_close_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'dirty'
    )`,
  ).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_lead_visits_point ON lead_visits (point_id, in_time)`).run();
  db.prepare(
    `CREATE INDEX IF NOT EXISTS idx_lead_visits_open ON lead_visits (event_id, attendee_email, status)`,
  ).run();

  db.prepare(
    `CREATE TABLE IF NOT EXISTS lead_booth_leads (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      point_id TEXT NOT NULL,
      attendee_email TEXT,
      attendee_cloud_id TEXT,
      rating TEXT,
      note TEXT NOT NULL DEFAULT '',
      visit_count INTEGER NOT NULL DEFAULT 0,
      first_visit_at TEXT,
      last_visit_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'dirty',
      UNIQUE (point_id, attendee_email)
    )`,
  ).run();

  // Event-wide ("universal") scanner link — one per event, local to this PC
  db.prepare(
    `CREATE TABLE IF NOT EXISTS lead_links (
      event_id TEXT PRIMARY KEY,
      scan_token TEXT NOT NULL UNIQUE,
      token_expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ).run();

  // Why the cloud refused a record (sync_state = 'rejected'); cleared when it syncs
  for (const table of ["lead_points", "lead_sessions", "lead_visits", "lead_booth_leads"]) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes("sync_error")) db.prepare(`ALTER TABLE ${table} ADD COLUMN sync_error TEXT`).run();
  }

  // When rating / note were last changed on this PC (null = not since the last pull). Scans
  // also bump updated_at, so the cloud only takes a rating / note that was really set here.
  {
    const cols = db.prepare("PRAGMA table_info(lead_booth_leads)").all().map((c) => c.name);
    if (!cols.includes("rated_at")) db.prepare(`ALTER TABLE lead_booth_leads ADD COLUMN rated_at TEXT`).run();
  }

  // Points / sessions deleted here, so the sync can delete them on the cloud too
  db.prepare(
    `CREATE TABLE IF NOT EXISTS lead_tombstones (
      kind TEXT NOT NULL,
      id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      PRIMARY KEY (kind, id)
    )`,
  ).run();
}

module.exports = runMigrations;
