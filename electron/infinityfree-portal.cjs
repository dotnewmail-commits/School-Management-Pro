const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const ftp = require('basic-ftp');
const attendanceQueries = require('./attendance-queries.cjs');

const DEFAULT_MONTHS = [
  'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December', 'January', 'February', 'March',
];

const DEFAULT_INFINITY_CONFIG = {
  ftpHost: 'ftpupload.net',
  ftpUser: 'if0_43597260',
  ftpPassword: 'gD8jkwmyUV',
  remoteDir: '/schoolmanagementpro.rf.gd/htdocs',
  portalUrl: 'https://schoolmanagementpro.rf.gd',
  teacherPin: '4321',
  lastSyncedAt: '',
};

function getConfigPath(userDataDir) {
  return path.join(userDataDir, 'infinityfree-config.json');
}

function loadConfig(userDataDir) {
  try {
    const p = getConfigPath(userDataDir);
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      return {
        ...DEFAULT_INFINITY_CONFIG,
        ...parsed,
        ftpHost: parsed?.ftpHost || DEFAULT_INFINITY_CONFIG.ftpHost,
        ftpUser: parsed?.ftpUser || DEFAULT_INFINITY_CONFIG.ftpUser,
        ftpPassword: parsed?.ftpPassword || DEFAULT_INFINITY_CONFIG.ftpPassword,
        remoteDir: parsed?.remoteDir || DEFAULT_INFINITY_CONFIG.remoteDir,
        portalUrl: parsed?.portalUrl || DEFAULT_INFINITY_CONFIG.portalUrl,
      };
    }
  } catch {}
  return { ...DEFAULT_INFINITY_CONFIG };
}

function saveConfig(userDataDir, cfg) {
  const cur = loadConfig(userDataDir);
  const next = {
    ...cur,
    ftpHost: String(cfg?.ftpHost || cur.ftpHost).trim(),
    ftpUser: String(cfg?.ftpUser || cur.ftpUser).trim(),
    ftpPassword: String(cfg?.ftpPassword || cur.ftpPassword),
    remoteDir: String(cfg?.remoteDir || cur.remoteDir).trim(),
    portalUrl: String(cfg?.portalUrl || cur.portalUrl).trim(),
    teacherPin: String(cfg?.teacherPin || cur.teacherPin || '4321').trim(),
    lastSyncedAt: cfg?.lastSyncedAt ?? cur.lastSyncedAt ?? '',
  };
  fs.writeFileSync(getConfigPath(userDataDir), JSON.stringify(next, null, 2));
  return next;
}

function buildPortalSnapshot(db, cfg) {
  const settings = db.queryOne('SELECT school_name, session, address, phone, email, currency FROM school_settings LIMIT 1') || {};
  const session = settings.session || '2026-2027';
  const students = db.queryAll("SELECT admission_no, name, father_name, class_name, section, adm_date, father_nic, b_form_nic, mobile, family_no, status, monthly_fee FROM students ORDER BY admission_no ASC");
  const bills = db.queryAll('SELECT admission_no, month_name, total_amount, discount, paid_amount, balance, status, settlement_state FROM fee_bills WHERE session = ?', [session]);
  const txs = db.queryAll('SELECT admission_no, invoice_id, amount, pay_date, month_name, payment_method, received_by, idempotency_key, is_reversed FROM fee_transactions WHERE session = ? ORDER BY pay_date ASC, id ASC', [session]);

  let attRows = [];
  try {
    attRows = db.queryAll('SELECT admission_no, month_name, day_num, status FROM attendance_monthly WHERE session = ? ORDER BY id DESC', [session]);
  } catch {}

  let examRows = [];
  try {
    examRows = db.queryAll('SELECT admission_no, exam_name, subject, max_marks, obt_marks, grade FROM exam_marks WHERE session = ? ORDER BY id ASC', [session]);
  } catch {}

  const billsByAdm = new Map();
  for (const b of bills) {
    const adm = Number(b.admission_no);
    if (!billsByAdm.has(adm)) billsByAdm.set(adm, []);
    billsByAdm.get(adm).push(b);
  }
  const txByAdm = new Map();
  for (const t of txs) {
    const adm = Number(t.admission_no);
    if (!txByAdm.has(adm)) txByAdm.set(adm, []);
    txByAdm.get(adm).push(t);
  }
  const attLabel = (st) => {
    const s = String(st || '').toUpperCase();
    if (s === 'P' || s === 'PRESENT') return 'Present';
    if (s === 'A' || s === 'ABSENT') return 'Absent';
    if (s === 'L' || s === 'LEAVE') return 'Leave';
    return s || 'Present';
  };
  const attByAdm = new Map();
  for (const a of attRows) {
    const adm = Number(a.admission_no);
    if (!attByAdm.has(adm)) attByAdm.set(adm, []);
    if (attByAdm.get(adm).length < 30) {
      attByAdm.get(adm).push({
        date: `${String(a.day_num).padStart(2, '0')} ${a.month_name || ''}`,
        status: attLabel(a.status),
      });
    }
  }
  const examByAdm = new Map();
  for (const ex of examRows) {
    const adm = Number(ex.admission_no);
    if (!examByAdm.has(adm)) examByAdm.set(adm, []);
    examByAdm.get(adm).push({
      exam: ex.exam_name || '',
      subject: ex.subject || '',
      max: Number(ex.max_marks) || 0,
      obt: Number(ex.obt_marks) || 0,
      grade: ex.grade || '',
    });
  }

  function formatTxDate(d) {
    const s = String(d || '').trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  function extractTxTime(tx) {
    const pd = String(tx.pay_date || '').trim();
    const tm = pd.match(/(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)/i);
    if (tm && pd.length > 10) return tm[1];
    const ik = String(tx.idempotency_key || '');
    const parts = ik.split(':');
    const last = parts[parts.length - 1];
    if (/^\d{13}$/.test(last)) {
      const dt = new Date(Number(last));
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      }
    }
    return '';
  }

  const studentRecords = students.map((s) => {
    const adm = Number(s.admission_no);
    const sBills = billsByAdm.get(adm) || [];
    const sTxs = (txByAdm.get(adm) || []).filter((t) => !t.is_reversed && Number(t.amount) > 0);
    const sAtt = attByAdm.get(adm) || [];
    const sEx = examByAdm.get(adm) || [];
    const currentDue = sBills.reduce((acc, b) => (String(b.settlement_state || '') === 'CARRIED_FORWARD_OUT' ? acc : acc + Math.max(0, Number(b.balance) || 0)), 0);
    const totalPaid = sTxs.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const totalBilled = sBills.reduce((acc, b) => (String(b.settlement_state || '') === 'CARRIED_FORWARD_OUT' ? acc : acc + Math.max(0, Number(b.total_amount) || 0)), 0);
    const lastTx = sTxs.length > 0 ? sTxs[sTxs.length - 1] : null;
    const nicClean = String(s.father_nic || '').replace(/[\s-]/g, '');
    const bFormClean = String(s.b_form_nic || '').replace(/[\s-]/g, '');
    const pinHint = nicClean.length >= 4 ? nicClean.slice(-4) : (bFormClean.length >= 4 ? bFormClean.slice(-4) : '');

    const payments = sTxs.map((t) => ({
      receipt: t.invoice_id || '',
      date: formatTxDate(t.pay_date),
      time: extractTxTime(t),
      month: t.month_name || '',
      method: t.payment_method || 'Cash',
      amount: Math.round(Number(t.amount) || 0),
      received_by: t.received_by || 'Admin',
    }));

    return {
      admission_no: adm,
      name: s.name || '',
      father_name: s.father_name || '',
      class_name: s.class_name || '',
      section: s.section || 'A',
      adm_date: s.adm_date || '',
      family_no: String(s.family_no || adm),
      status: s.status || 'Active',
      pin_last4: pinHint,
      total_billed: Math.round(totalBilled),
      total_paid: Math.round(totalPaid),
      current_due: Math.round(currentDue),
      last_paid: lastTx ? {
        amount: Math.round(Number(lastTx.amount) || 0),
        date: formatTxDate(lastTx.pay_date),
        time: extractTxTime(lastTx),
        month: lastTx.month_name || '',
        method: lastTx.payment_method || 'Cash',
        receipt: lastTx.invoice_id || '',
      } : null,
      payments: payments.reverse(),
      months: DEFAULT_MONTHS.map((m) => {
        const b = sBills.find((x) => x.month_name === m);
        const mPays = payments.filter((p) => p.month === m);
        const lastMPay = mPays.length > 0 ? mPays[mPays.length - 1] : null;
        return {
          month: m,
          billed: b ? Number(b.total_amount) || 0 : 0,
          discount: b ? Math.abs(Number(b.discount) || 0) : 0,
          paid: b ? Number(b.paid_amount) || 0 : 0,
          balance: b ? Number(b.balance) || 0 : 0,
          status: b ? (b.status || 'Unpaid') : '-',
          paid_at: lastMPay ? (lastMPay.time ? `${lastMPay.date} ${lastMPay.time}` : lastMPay.date) : '',
        };
      }),
      attendance: sAtt,
      exams: sEx,
    };
  });

  return {
    generated_at: new Date().toISOString(),
    school: {
      name: settings.school_name || 'School Management Pro',
      session,
      address: settings.address || '',
      phone: settings.phone || '',
      currency: settings.currency || 'Rs.',
    },
    teacher_pin: String(cfg?.teacherPin || '4321'),
    students: studentRecords,
  };
}

function generatePhpPortalHtml() {
  return `<?php
session_start();
$dataFile = __DIR__ . '/school_portal_data.json';
$attFile  = __DIR__ . '/teacher_attendance.json';
$msgFile  = __DIR__ . '/portal_messages.json';
$voiceDir = __DIR__ . '/portal_voices';
$data = file_exists($dataFile) ? json_decode(file_get_contents($dataFile), true) : null;
$schoolName = $data['school']['name'] ?? 'School Management Pro';
$session    = $data['school']['session'] ?? '2026-2027';
$address    = $data['school']['address'] ?? '';
$phone      = $data['school']['phone'] ?? '';
$currency   = $data['school']['currency'] ?? 'Rs.';
$teacherPin = $data['teacher_pin'] ?? '4321';
$students   = $data['students'] ?? [];

$msg = '';
$err = '';
if (isset($_GET['logout'])) {
  session_destroy();
  header('Location: index.php');
  exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $action = $_POST['action'] ?? '';
  if ($action === 'student_login') {
    $q = trim($_POST['query'] ?? '');
    $pin = preg_replace('/\D/', '', trim($_POST['pin'] ?? ''));
    $matched = [];
    $missingNic = false;
    foreach ($students as $s) {
      if ((string)$s['admission_no'] === $q || strcasecmp((string)$s['family_no'], $q) === 0) {
        if (($s['pin_last4'] ?? '') === '') {
          $missingNic = true;
        } elseif ($pin !== '' && $pin === $s['pin_last4']) {
          $matched[] = $s;
        }
      }
    }
    if (count($matched) > 0) {
      $_SESSION['role'] = 'student';
      $_SESSION['query'] = $q;
      $_SESSION['adm'] = $matched[0]['admission_no'];
    } elseif ($missingNic) {
      $err = 'Father CNIC is not registered for this student yet. Please contact the school office.';
    } else {
      $err = 'Invalid Admission/Family No. or Father CNIC last 4 digits.';
    }
  } elseif ($action === 'teacher_login') {
    $pin = trim($_POST['teacher_pin'] ?? '');
    if ($pin === $teacherPin) {
      $_SESSION['role'] = 'teacher';
    } else {
      $err = 'Incorrect Teacher PIN.';
    }
  } elseif ($action === 'save_attendance' && ($_SESSION['role'] ?? '') === 'teacher') {
    $attDate = $_POST['att_date'] ?? date('Y-m-d');
    $statuses = $_POST['status'] ?? [];
    $existing = file_exists($attFile) ? json_decode(file_get_contents($attFile), true) : [];
    if (!is_array($existing)) $existing = [];
    $savedCount = 0;
    foreach ($statuses as $admNo => $st) {
      $key = $attDate . '_' . intval($admNo);
      $existing[$key] = [
        'date' => $attDate,
        'admission_no' => intval($admNo),
        'status' => $st,
        'marked_at' => date('c'),
      ];
      $savedCount++;
    }
    file_put_contents($attFile, json_encode($existing, JSON_PRETTY_PRINT));
    $msg = "Attendance saved for {$savedCount} student(s) on " . htmlspecialchars($attDate) . "!";
  } elseif ($action === 'send_teacher_message' && ($_SESSION['role'] ?? '') === 'teacher') {
    $targetType = $_POST['target_type'] ?? 'all';
    $targetAdm  = intval($_POST['target_adm'] ?? 0);
    $targetCls  = trim($_POST['target_class'] ?? '');
    $bodyText   = trim($_POST['body'] ?? '');
    if ($bodyText !== '') {
      $allMsgs = file_exists($msgFile) ? json_decode(file_get_contents($msgFile), true) : [];
      if (!is_array($allMsgs)) $allMsgs = [];
      $allMsgs[] = [
        'id' => uniqid('msg_'),
        'sender' => 'teacher',
        'target_type' => $targetType,
        'admission_no' => $targetAdm,
        'class_name' => $targetCls,
        'body' => $bodyText,
        'voice_url' => '',
        'created_at' => date('d/m/Y h:i A'),
      ];
      file_put_contents($msgFile, json_encode($allMsgs, JSON_PRETTY_PRINT));
      $msg = 'Message sent to parent inbox!';
    } else {
      $err = 'Please write a message before sending.';
    }
  } elseif ($action === 'send_parent_message' && ($_SESSION['role'] ?? '') === 'student') {
    $admNo    = intval($_POST['admission_no'] ?? 0);
    $stuName  = trim($_POST['student_name'] ?? '');
    $clsName  = trim($_POST['class_name'] ?? '');
    $bodyText = trim($_POST['body'] ?? '');
    $voiceB64 = $_POST['voice_data'] ?? '';
    $voiceUrl = '';
    if ($voiceB64 !== '' && preg_match('/^data:audio\/([a-zA-Z0-9.+-]+);base64,(.+)$/', $voiceB64, $vm)) {
      if (!is_dir($voiceDir)) @mkdir($voiceDir, 0755, true);
      $ext = strtolower($vm[1]);
      if (str_contains($ext, 'ogg')) $ext = 'ogg';
      elseif (str_contains($ext, 'mp4') || str_contains($ext, 'm4a')) $ext = 'm4a';
      elseif (str_contains($ext, 'mpeg') || str_contains($ext, 'mp3')) $ext = 'mp3';
      else $ext = 'webm';
      $fname = 'voice_' . $admNo . '_' . time() . '_' . rand(100, 999) . '.' . $ext;
      $bin = base64_decode($vm[2]);
      if ($bin !== false && strlen($bin) > 100) {
        file_put_contents($voiceDir . '/' . $fname, $bin);
        $voiceUrl = 'portal_voices/' . $fname;
      }
    }
    if ($bodyText !== '' || $voiceUrl !== '') {
      $allMsgs = file_exists($msgFile) ? json_decode(file_get_contents($msgFile), true) : [];
      if (!is_array($allMsgs)) $allMsgs = [];
      $allMsgs[] = [
        'id' => uniqid('msg_'),
        'sender' => 'parent',
        'target_type' => 'student',
        'admission_no' => $admNo,
        'student_name' => $stuName,
        'class_name' => $clsName,
        'body' => $bodyText,
        'voice_url' => $voiceUrl,
        'created_at' => date('d/m/Y h:i A'),
      ];
      file_put_contents($msgFile, json_encode($allMsgs, JSON_PRETTY_PRINT));
      $msg = $voiceUrl !== '' ? 'Voice message sent to teacher!' : 'Message sent to teacher!';
    } else {
      $err = 'Please write a message or record a voice note.';
    }
  }
}

$role = $_SESSION['role'] ?? '';
$portalAtt = file_exists($attFile) ? json_decode(file_get_contents($attFile), true) : [];
if (!is_array($portalAtt)) $portalAtt = [];
$portalMsgs = file_exists($msgFile) ? json_decode(file_get_contents($msgFile), true) : [];
if (!is_array($portalMsgs)) $portalMsgs = [];
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title><?php echo htmlspecialchars($schoolName); ?> &bull; Teacher &amp; Parent Portal</title>
  <style>
    :root { --bg:#0f172a; --card:#ffffff; --muted:#64748b; --border:#e2e8f0; --primary:#4f46e5; --green:#059669; --red:#dc2626; }
    * { box-sizing:border-box; }
    body { font-family:'Segoe UI',system-ui,-apple-system,sans-serif; background:#f1f5f9; color:#0f172a; margin:0; padding:14px; }
    .wrap { max-width:980px; margin:0 auto; }
    .hero { background:linear-gradient(135deg,#1e1b4b,#312e81,#0369a1); color:#fff; border-radius:20px; padding:22px 24px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; box-shadow:0 10px 28px rgba(30,27,75,.2); }
    .hero h1 { margin:0; font-size:21px; font-weight:800; letter-spacing:-.2px; }
    .hero .sub { font-size:12px; color:#cbd5e1; margin-top:4px; }
    .card { background:#fff; border-radius:18px; padding:20px; box-shadow:0 4px 16px rgba(15,23,42,.06); margin-bottom:16px; border:1px solid var(--border); }
    .grid2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:16px; }
    .grid3 { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin-bottom:14px; }
    .stat { background:#f8fafc; border:1px solid var(--border); border-radius:14px; padding:14px; }
    .stat .lbl { font-size:11px; font-weight:700; text-transform:uppercase; color:var(--muted); }
    .stat .val { font-size:22px; font-weight:800; margin-top:4px; }
    label { display:block; font-size:12px; font-weight:700; margin:10px 0 4px; color:#334155; }
    input, select { width:100%; padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px; font-size:14px; background:#fff; }
    .btn { background:var(--primary); color:#fff; border:0; border-radius:10px; padding:10px 16px; font-weight:700; cursor:pointer; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; gap:6px; font-size:13px; }
    .btn-green { background:var(--green); }
    .btn-dark { background:#1e293b; }
    .btn-ghost { background:rgba(255,255,255,.15); color:#fff; border:1px solid rgba(255,255,255,.25); }
    .err { background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; padding:11px 14px; border-radius:12px; font-size:13px; font-weight:600; margin-bottom:14px; }
    .ok { background:#ecfdf5; border:1px solid #a7f3d0; color:#047857; padding:11px 14px; border-radius:12px; font-size:13px; font-weight:600; margin-bottom:14px; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th, td { padding:9px 10px; border-bottom:1px solid var(--border); text-align:left; }
    th { background:#f8fafc; font-size:11px; text-transform:uppercase; color:#475569; font-weight:700; }
    .badge { padding:3px 9px; border-radius:999px; font-size:11px; font-weight:700; display:inline-block; }
    .paid, .present { background:#d1fae5; color:#065f46; }
    .partial, .leave { background:#fef3c7; color:#92400e; }
    .unpaid, .absent { background:#fee2e2; color:#991b1b; }
    .sib-bar { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
    .sib-btn { padding:8px 12px; border-radius:10px; text-decoration:none; font-size:12px; font-weight:700; border:1px solid #cbd5e1; color:#1e293b; background:#fff; }
    .sib-btn.active { background:#4f46e5; color:#fff; border-color:#4f46e5; }
    .pill-group { display:flex; gap:6px; }
    .pill-group label { margin:0; cursor:pointer; }
    .pill-group input { display:none; }
    .pill-group span { display:inline-block; padding:5px 10px; border-radius:8px; font-size:12px; font-weight:700; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; }
    .pill-group input[value="Present"]:checked + span { background:#059669; color:#fff; border-color:#059669; }
    .pill-group input[value="Absent"]:checked + span { background:#dc2626; color:#fff; border-color:#dc2626; }
    .pill-group input[value="Leave"]:checked + span { background:#d97706; color:#fff; border-color:#d97706; }
    @media (max-width:600px) { .hero { padding:16px; } .card { padding:14px; } th, td { padding:7px 6px; font-size:12px; } }
  </style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div>
      <h1><?php echo htmlspecialchars($schoolName); ?></h1>
      <div class="sub">Parent &amp; Teacher Portal &bull; Session <?php echo htmlspecialchars($session); ?><?php echo $phone ? ' &bull; ' . htmlspecialchars($phone) : ''; ?></div>
    </div>
    <?php if ($role): ?>
      <a class="btn btn-ghost" href="?logout=1">Logout</a>
    <?php endif; ?>
  </div>

  <?php if ($err): ?><div class="err"><?php echo htmlspecialchars($err); ?></div><?php endif; ?>
  <?php if ($msg): ?><div class="ok"><?php echo htmlspecialchars($msg); ?></div><?php endif; ?>

  <?php if (!$data): ?>
    <div class="card">Portal data has not been synced yet. Click <b>Sync Portal Now</b> in School Management Pro &rarr; Settings.</div>
  <?php elseif (!$role): ?>
    <div class="grid2">
      <div class="card">
        <h2 style="margin:0 0 4px;font-size:17px;color:#1e1b4b;">Parent &amp; Student Panel</h2>
        <p style="margin:0 0 12px;font-size:12px;color:var(--muted);">View fee history, total family balance, attendance &amp; exam results.</p>
        <form method="post">
          <input type="hidden" name="action" value="student_login" />
          <label>Admission No. or Family No.</label>
          <input name="query" required placeholder="e.g. 1 or 001" />
          <label>Father CNIC (Last 4 Digits)</label>
          <input name="pin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="e.g. 9417" />
          <button type="submit" class="btn" style="margin-top:14px;width:100%;">Open Parent Panel</button>
        </form>
      </div>
      <div class="card">
        <h2 style="margin:0 0 4px;font-size:17px;color:#065f46;">Teacher Panel</h2>
        <p style="margin:0 0 12px;font-size:12px;color:var(--muted);">Mark daily class attendance and sync directly to the school office.</p>
        <form method="post">
          <input type="hidden" name="action" value="teacher_login" />
          <label>Teacher PIN</label>
          <input type="password" name="teacher_pin" required placeholder="Enter Teacher PIN" />
          <button type="submit" class="btn btn-green" style="margin-top:14px;width:100%;">Open Teacher Panel</button>
        </form>
      </div>
    </div>
  <?php elseif ($role === 'student'):
    $q = $_SESSION['query'] ?? '';
    $famStudents = array_values(array_filter($students, fn($s) => (string)$s['admission_no'] === $q || strcasecmp((string)$s['family_no'], $q) === 0));
    $selAdm = isset($_GET['adm']) ? intval($_GET['adm']) : ($_SESSION['adm'] ?? ($famStudents[0]['admission_no'] ?? 0));
    $active = $famStudents[0] ?? null;
    $famDue = 0; $famPaid = 0;
    foreach ($famStudents as $fs) {
      $famDue += intval($fs['current_due']);
      $famPaid += intval($fs['total_paid'] ?? 0);
      if (intval($fs['admission_no']) === $selAdm) $active = $fs;
    }
  ?>
    <div class="card">
      <div class="grid3">
        <div class="stat">
          <div class="lbl">Student Balance</div>
          <div class="val" style="color:<?php echo ($active['current_due'] ?? 0) > 0 ? '#dc2626' : '#059669'; ?>;">
            <?php echo htmlspecialchars($currency . ' ' . number_format($active['current_due'] ?? 0)); ?>
          </div>
          <div style="font-size:11px;color:#64748b;margin-top:3px;">Paid: <?php echo htmlspecialchars($currency . ' ' . number_format($active['total_paid'] ?? 0)); ?></div>
        </div>
        <div class="stat" style="background:#eef2ff;border-color:#c7d2fe;">
          <div class="lbl" style="color:#4338ca;">Family Total Balance (<?php echo count($famStudents); ?>)</div>
          <div class="val" style="color:#3730a3;">
            <?php echo htmlspecialchars($currency . ' ' . number_format($famDue)); ?>
          </div>
          <div style="font-size:11px;color:#4338ca;margin-top:3px;">Family Paid: <?php echo htmlspecialchars($currency . ' ' . number_format($famPaid)); ?></div>
        </div>
        <div class="stat" style="background:#ecfdf5;border-color:#a7f3d0;">
          <div class="lbl" style="color:#047857;">Last Paid (This Student)</div>
          <?php if (!empty($active['last_paid'])): ?>
            <div class="val" style="color:#047857;"><?php echo htmlspecialchars($currency . ' ' . number_format($active['last_paid']['amount'])); ?></div>
            <div style="font-size:11px;color:#065f46;margin-top:3px;">
              <?php echo htmlspecialchars($active['last_paid']['date'] . (!empty($active['last_paid']['time']) ? ' at ' . $active['last_paid']['time'] : '') . ' • ' . $active['last_paid']['month']); ?>
            </div>
          <?php else: ?>
            <div class="val" style="font-size:15px;color:#64748b;">No payments yet</div>
          <?php endif; ?>
        </div>
      </div>

      <?php if (count($famStudents) > 1): ?>
        <div style="font-size:12px;font-weight:700;color:#475569;">Siblings in Family <?php echo htmlspecialchars($active['family_no'] ?? ''); ?> (tap to switch):</div>
        <div class="sib-bar">
          <?php foreach ($famStudents as $fs): ?>
            <a class="sib-btn <?php echo intval($fs['admission_no']) === intval($active['admission_no']) ? 'active' : ''; ?>" href="?adm=<?php echo intval($fs['admission_no']); ?>">
              #<?php echo intval($fs['admission_no']); ?> <?php echo htmlspecialchars($fs['name']); ?> &bull; <?php echo htmlspecialchars($currency . ' ' . number_format($fs['current_due'])); ?>
            </a>
          <?php endforeach; ?>
        </div>
      <?php endif; ?>
    </div>

    <?php if ($active): ?>
      <div class="card">
        <h3 style="margin:0 0 6px;"><?php echo htmlspecialchars($active['name']); ?> <span style="font-size:13px;color:#64748b;font-weight:600;">(Adm #<?php echo intval($active['admission_no']); ?>)</span></h3>
        <div style="font-size:13px;color:#475569;margin-bottom:14px;">
          Class: <b><?php echo htmlspecialchars($active['class_name'] . ' (' . $active['section'] . ')'); ?></b> &bull;
          Father: <b><?php echo htmlspecialchars($active['father_name']); ?></b> &bull;
          Admitted: <b><?php echo htmlspecialchars($active['adm_date'] ?: 'N/A'); ?></b>
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead><tr><th>Month</th><th>Billed</th><th>Discount</th><th>Paid</th><th>Balance</th><th>Status</th><th>Paid Date &amp; Time</th></tr></thead>
            <tbody>
            <?php foreach ($active['months'] as $m): ?>
              <tr>
                <td><b><?php echo htmlspecialchars($m['month']); ?></b></td>
                <td><?php echo $m['billed'] > 0 ? htmlspecialchars($currency . ' ' . number_format($m['billed'])) : '-'; ?></td>
                <td><?php echo ($m['discount'] ?? 0) > 0 ? htmlspecialchars($currency . ' ' . number_format($m['discount'])) : '-'; ?></td>
                <td><?php echo $m['paid'] > 0 ? htmlspecialchars($currency . ' ' . number_format($m['paid'])) : '-'; ?></td>
                <td><?php echo $m['billed'] > 0 ? htmlspecialchars($currency . ' ' . number_format($m['balance'])) : '-'; ?></td>
                <td>
                  <?php if ($m['status'] !== '-'): ?>
                    <span class="badge <?php echo strtolower($m['status']) === 'paid' ? 'paid' : (strtolower($m['status']) === 'partial' ? 'partial' : 'unpaid'); ?>"><?php echo htmlspecialchars($m['status']); ?></span>
                  <?php else: ?>-<?php endif; ?>
                </td>
                <td style="font-size:12px;color:#475569;"><?php echo !empty($m['paid_at']) ? htmlspecialchars($m['paid_at']) : '-'; ?></td>
              </tr>
            <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 10px;font-size:15px;">Payment History (When &amp; How Much Paid)</h3>
        <?php if (empty($active['payments'])): ?>
          <div style="font-size:13px;color:#64748b;">No payments recorded yet for this session.</div>
        <?php else: ?>
          <div style="overflow-x:auto;">
            <table>
              <thead><tr><th>Receipt #</th><th>Paid Date</th><th>Time</th><th>Month</th><th>Method</th><th>Amount Paid</th></tr></thead>
              <tbody>
              <?php foreach ($active['payments'] as $p): ?>
                <tr>
                  <td style="font-family:monospace;font-weight:700;color:#4338ca;"><?php echo htmlspecialchars($p['receipt']); ?></td>
                  <td><?php echo htmlspecialchars($p['date']); ?></td>
                  <td><?php echo !empty($p['time']) ? htmlspecialchars($p['time']) : '-'; ?></td>
                  <td><?php echo htmlspecialchars($p['month'] ?: '-'); ?></td>
                  <td><?php echo htmlspecialchars($p['method'] ?: 'Cash'); ?></td>
                  <td style="font-weight:800;color:#059669;"><?php echo htmlspecialchars($currency . ' ' . number_format($p['amount'])); ?></td>
                </tr>
              <?php endforeach; ?>
              </tbody>
            </table>
          </div>
        <?php endif; ?>
      </div>

      <?php if (!empty($active['attendance'])): ?>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:15px;">Recent Attendance</h3>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <?php foreach (array_slice($active['attendance'], 0, 15) as $a): ?>
              <span class="badge <?php echo strtolower($a['status']); ?>"><?php echo htmlspecialchars($a['date'] . ': ' . $a['status']); ?></span>
            <?php endforeach; ?>
          </div>
        </div>
      <?php endif; ?>

      <?php if (!empty($active['exams'])): ?>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:15px;">Exam Results</h3>
          <table>
            <thead><tr><th>Exam</th><th>Subject</th><th>Obtained</th><th>Total</th><th>Grade</th></tr></thead>
            <tbody>
            <?php foreach ($active['exams'] as $ex): ?>
              <tr>
                <td><?php echo htmlspecialchars($ex['exam']); ?></td>
                <td><b><?php echo htmlspecialchars($ex['subject']); ?></b></td>
                <td><?php echo htmlspecialchars($ex['obt']); ?></td>
                <td><?php echo htmlspecialchars($ex['max']); ?></td>
                <td><b><?php echo htmlspecialchars($ex['grade'] ?: '-'); ?></b></td>
              </tr>
            <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      <?php endif; ?>

      <?php
        $myMsgs = array_values(array_filter($portalMsgs, function($m) use ($active) {
          if (($m['sender'] ?? '') === 'parent') {
            return intval($m['admission_no'] ?? 0) === intval($active['admission_no']);
          }
          $tt = $m['target_type'] ?? 'all';
          if ($tt === 'all') return true;
          if ($tt === 'class') return strcasecmp((string)($m['class_name'] ?? ''), (string)($active['class_name'] ?? '')) === 0;
          return intval($m['admission_no'] ?? 0) === intval($active['admission_no']);
        }));
        $myMsgs = array_reverse($myMsgs);
      ?>
      <div class="card">
        <h3 style="margin:0 0 6px;font-size:16px;color:#1e1b4b;">Message Inbox (Teacher &amp; Parent Voice Notes)</h3>
        <p style="margin:0 0 12px;font-size:12px;color:#64748b;">Receive updates from teachers and send text or voice messages back.</p>

        <form method="post" id="parentMsgForm" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px;margin-bottom:14px;">
          <input type="hidden" name="action" value="send_parent_message" />
          <input type="hidden" name="admission_no" value="<?php echo intval($active['admission_no']); ?>" />
          <input type="hidden" name="student_name" value="<?php echo htmlspecialchars($active['name']); ?>" />
          <input type="hidden" name="class_name" value="<?php echo htmlspecialchars($active['class_name']); ?>" />
          <input type="hidden" name="voice_data" id="voiceDataInput" value="" />
          <textarea name="body" rows="2" placeholder="Write a message to teacher (optional if sending voice note)..." style="width:100%;padding:9px 11px;border:1px solid #cbd5e1;border-radius:10px;font-family:inherit;font-size:13px;resize:vertical;"></textarea>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;">
            <button type="button" id="recBtn" class="btn btn-dark" style="padding:8px 12px;font-size:12px;">Record Voice</button>
            <span id="recStatus" style="font-size:12px;color:#64748b;font-weight:600;"></span>
            <audio id="recPreview" controls style="display:none;height:34px;max-width:240px;"></audio>
            <button type="submit" class="btn" style="margin-left:auto;padding:8px 14px;font-size:12px;">Send Message</button>
          </div>
        </form>

        <?php if (empty($myMsgs)): ?>
          <div style="font-size:13px;color:#64748b;">No messages in your inbox yet.</div>
        <?php else: ?>
          <div style="display:flex;flex-direction:column;gap:10px;max-height:360px;overflow-y:auto;">
            <?php foreach ($myMsgs as $m): $isTeacher = ($m['sender'] ?? '') === 'teacher'; ?>
              <div style="padding:11px 14px;border-radius:12px;border:1px solid <?php echo $isTeacher ? '#c7d2fe' : '#a7f3d0'; ?>;background:<?php echo $isTeacher ? '#eef2ff' : '#ecfdf5'; ?>;">
                <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;font-weight:700;color:<?php echo $isTeacher ? '#3730a3' : '#065f46'; ?>;margin-bottom:4px;">
                  <span><?php echo $isTeacher ? 'From Teacher' : 'Sent by Parent'; ?></span>
                  <span style="color:#64748b;font-weight:600;"><?php echo htmlspecialchars($m['created_at'] ?? ''); ?></span>
                </div>
                <?php if (!empty($m['body'])): ?>
                  <div style="font-size:13px;color:#0f172a;white-space:pre-wrap;"><?php echo htmlspecialchars($m['body']); ?></div>
                <?php endif; ?>
                <?php if (!empty($m['voice_url'])): ?>
                  <audio controls src="<?php echo htmlspecialchars($m['voice_url']); ?>" style="margin-top:6px;width:100%;max-width:320px;height:36px;"></audio>
                <?php endif; ?>
              </div>
            <?php endforeach; ?>
          </div>
        <?php endif; ?>
      </div>

      <script>
      (function(){
        var recBtn = document.getElementById('recBtn');
        var recStatus = document.getElementById('recStatus');
        var recPreview = document.getElementById('recPreview');
        var voiceInput = document.getElementById('voiceDataInput');
        if (!recBtn) return;
        var recorder = null, chunks = [], timer = null, sec = 0, stream = null;
        recBtn.addEventListener('click', async function(){
          if (recorder && recorder.state === 'recording') {
            recorder.stop();
            return;
          }
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            recStatus.textContent = 'Microphone not supported on this browser.';
            return;
          }
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            chunks = [];
            recorder = new MediaRecorder(stream);
            recorder.ondataavailable = function(e){ if (e.data && e.data.size > 0) chunks.push(e.data); };
            recorder.onstop = function(){
              clearInterval(timer);
              if (stream) stream.getTracks().forEach(function(t){ t.stop(); });
              var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
              recPreview.src = URL.createObjectURL(blob);
              recPreview.style.display = 'block';
              var reader = new FileReader();
              reader.onloadend = function(){ voiceInput.value = reader.result || ''; };
              reader.readAsDataURL(blob);
              recBtn.textContent = 'Record Again';
              recBtn.style.background = '#1e293b';
              recStatus.textContent = 'Voice ready (' + sec + 's)';
            };
            recorder.start();
            sec = 0;
            recBtn.textContent = 'Stop Recording';
            recBtn.style.background = '#dc2626';
            recStatus.textContent = 'Recording 0s...';
            timer = setInterval(function(){ sec++; recStatus.textContent = 'Recording ' + sec + 's...'; }, 1000);
          } catch (err) {
            recStatus.textContent = 'Microphone permission denied.';
          }
        });
      })();
      </script>
    <?php endif; ?>

  <?php elseif ($role === 'teacher'):
    $classes = array_values(array_unique(array_map(fn($s) => $s['class_name'], $students)));
    $selClass = $_GET['class'] ?? ($classes[0] ?? '');
    $attDate = $_GET['date'] ?? date('Y-m-d');
    $filtered = array_values(array_filter($students, fn($s) => $s['class_name'] === $selClass && strtolower($s['status']) === 'active'));
  ?>
    <div class="card">
      <form method="get" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:16px;">
        <div style="flex:1;min-width:150px;">
          <label>Class</label>
          <select name="class" onchange="this.form.submit()">
            <?php foreach ($classes as $c): ?>
              <option value="<?php echo htmlspecialchars($c); ?>" <?php echo $c === $selClass ? 'selected' : ''; ?>><?php echo htmlspecialchars($c); ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        <div style="flex:1;min-width:150px;">
          <label>Date</label>
          <input type="date" name="date" value="<?php echo htmlspecialchars($attDate); ?>" onchange="this.form.submit()" />
        </div>
      </form>
      <form method="post">
        <input type="hidden" name="action" value="save_attendance" />
        <input type="hidden" name="att_date" value="<?php echo htmlspecialchars($attDate); ?>" />
        <div style="overflow-x:auto;">
          <table>
            <thead><tr><th>Adm #</th><th>Student Name</th><th>Father Name</th><th>Mark Attendance</th></tr></thead>
            <tbody>
            <?php foreach ($filtered as $s):
              $k = $attDate . '_' . intval($s['admission_no']);
              $curSt = $portalAtt[$k]['status'] ?? 'Present';
            ?>
              <tr>
                <td>#<?php echo intval($s['admission_no']); ?></td>
                <td><b><?php echo htmlspecialchars($s['name']); ?></b></td>
                <td><?php echo htmlspecialchars($s['father_name']); ?></td>
                <td>
                  <div class="pill-group">
                    <label><input type="radio" name="status[<?php echo intval($s['admission_no']); ?>]" value="Present" <?php echo $curSt === 'Present' ? 'checked' : ''; ?> /><span>Present</span></label>
                    <label><input type="radio" name="status[<?php echo intval($s['admission_no']); ?>]" value="Absent" <?php echo $curSt === 'Absent' ? 'checked' : ''; ?> /><span>Absent</span></label>
                    <label><input type="radio" name="status[<?php echo intval($s['admission_no']); ?>]" value="Leave" <?php echo $curSt === 'Leave' ? 'checked' : ''; ?> /><span>Leave</span></label>
                  </div>
                </td>
              </tr>
            <?php endforeach; ?>
            </tbody>
          </table>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <span style="font-size:12px;color:#64748b;">Showing <?php echo count($filtered); ?> active student(s) in <?php echo htmlspecialchars($selClass); ?></span>
          <button type="submit" class="btn btn-green">Save Attendance</button>
        </div>
      </form>
    </div>

    <div class="grid2">
      <div class="card">
        <h3 style="margin:0 0 6px;font-size:16px;color:#1e1b4b;">Send Message to Parents</h3>
        <form method="post">
          <input type="hidden" name="action" value="send_teacher_message" />
          <label>Send To</label>
          <select name="target_type" id="tTargetType" onchange="document.getElementById('tClassWrap').style.display=this.value==='class'?'block':'none';document.getElementById('tAdmWrap').style.display=this.value==='student'?'block':'none';">
            <option value="all">All Students / Parents</option>
            <option value="class">Specific Class</option>
            <option value="student">Specific Student</option>
          </select>
          <div id="tClassWrap" style="display:none;">
            <label>Select Class</label>
            <select name="target_class">
              <?php foreach ($classes as $c): ?>
                <option value="<?php echo htmlspecialchars($c); ?>"><?php echo htmlspecialchars($c); ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <div id="tAdmWrap" style="display:none;">
            <label>Select Student</label>
            <select name="target_adm">
              <?php foreach ($students as $st): ?>
                <option value="<?php echo intval($st['admission_no']); ?>">#<?php echo intval($st['admission_no']); ?> <?php echo htmlspecialchars($st['name'] . ' (' . $st['class_name'] . ')'); ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <label>Message</label>
          <textarea name="body" rows="3" required placeholder="Write announcement, homework, or fee reminder..." style="width:100%;padding:9px 11px;border:1px solid #cbd5e1;border-radius:10px;font-family:inherit;font-size:13px;"></textarea>
          <button type="submit" class="btn" style="margin-top:10px;width:100%;">Send Message to Parent Inbox</button>
        </form>
      </div>

      <div class="card">
        <h3 style="margin:0 0 6px;font-size:16px;color:#065f46;">Parent Messages &amp; Voice Notes</h3>
        <?php
          $parentMsgs = array_reverse(array_values(array_filter($portalMsgs, fn($m) => ($m['sender'] ?? '') === 'parent')));
        ?>
        <?php if (empty($parentMsgs)): ?>
          <div style="font-size:13px;color:#64748b;margin-top:8px;">No messages or voice notes from parents yet.</div>
        <?php else: ?>
          <div style="display:flex;flex-direction:column;gap:10px;max-height:320px;overflow-y:auto;margin-top:8px;">
            <?php foreach ($parentMsgs as $pm): ?>
              <div style="padding:10px 12px;border-radius:12px;border:1px solid #a7f3d0;background:#ecfdf5;">
                <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;color:#065f46;">
                  <span>#<?php echo intval($pm['admission_no'] ?? 0); ?> <?php echo htmlspecialchars(($pm['student_name'] ?? 'Student') . ' (' . ($pm['class_name'] ?? '') . ')'); ?></span>
                  <span style="color:#64748b;font-weight:600;"><?php echo htmlspecialchars($pm['created_at'] ?? ''); ?></span>
                </div>
                <?php if (!empty($pm['body'])): ?>
                  <div style="font-size:13px;color:#0f172a;margin-top:4px;white-space:pre-wrap;"><?php echo htmlspecialchars($pm['body']); ?></div>
                <?php endif; ?>
                <?php if (!empty($pm['voice_url'])): ?>
                  <audio controls src="<?php echo htmlspecialchars($pm['voice_url']); ?>" style="margin-top:6px;width:100%;height:34px;"></audio>
                <?php endif; ?>
              </div>
            <?php endforeach; ?>
          </div>
        <?php endif; ?>
      </div>
    </div>
  <?php endif; ?>
</div>
</body>
</html>`;
}

async function deployAndSyncPortal(db, userDataDir, cfgInput) {
  const cfg = saveConfig(userDataDir, cfgInput || loadConfig(userDataDir));
  const snapshot = buildPortalSnapshot(db, cfg);
  const phpHtml = generatePhpPortalHtml();

  const client = new ftp.Client(20000);
  try {
    await client.access({
      host: cfg.ftpHost,
      user: cfg.ftpUser,
      password: cfg.ftpPassword,
      secure: false,
    });
    const dirsToTry = [cfg.remoteDir, '/schoolmanagementpro.rf.gd/htdocs', '/htdocs'].filter(Boolean);
    let uploadedDir = '';
    for (const d of dirsToTry) {
      try {
        await client.cd(d);
        uploadedDir = d;
        break;
      } catch {}
    }
    if (!uploadedDir) {
      await client.ensureDir(cfg.remoteDir || '/htdocs');
      uploadedDir = cfg.remoteDir || '/htdocs';
    }
    await client.uploadFrom(Readable.from([phpHtml]), 'index.php');
    await client.uploadFrom(Readable.from([JSON.stringify(snapshot)]), 'school_portal_data.json');
    const updated = saveConfig(userDataDir, { ...cfg, remoteDir: uploadedDir, lastSyncedAt: new Date().toISOString() });
    return {
      ok: true,
      studentCount: snapshot.students.length,
      lastSyncedAt: updated.lastSyncedAt,
      remoteDir: uploadedDir,
      portalUrl: updated.portalUrl,
      config: updated,
    };
  } finally {
    client.close();
  }
}

async function pullTeacherAttendance(db, userDataDir, cfgInput) {
  const cfg = saveConfig(userDataDir, cfgInput || loadConfig(userDataDir));
  const tmpFile = path.join(userDataDir, 'tmp_teacher_attendance.json');
  const client = new ftp.Client(20000);
  try {
    await client.access({
      host: cfg.ftpHost,
      user: cfg.ftpUser,
      password: cfg.ftpPassword,
      secure: false,
    });
    await client.cd(cfg.remoteDir || '/schoolmanagementpro.rf.gd/htdocs');
    try {
      await client.downloadTo(tmpFile, 'teacher_attendance.json');
    } catch {
      return { ok: true, imported: 0, message: 'No teacher attendance submitted on the portal yet.' };
    }
    const raw = fs.readFileSync(tmpFile, 'utf8');
    try { fs.unlinkSync(tmpFile); } catch {}
    const parsed = JSON.parse(raw || '{}');
    const entries = Object.values(parsed || {});
    const settings = db.queryOne('SELECT session FROM school_settings LIMIT 1') || {};
    const session = settings.session || '2026-2027';
    const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const byMonth = new Map();
    for (const item of entries) {
      const admNo = Number(item.admission_no || 0);
      const attDate = String(item.date || '').trim();
      const m = attDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!admNo || !m) continue;
      const monthName = MONTH_NAMES[Math.max(0, Math.min(11, Number(m[2]) - 1))];
      const dayNum = Number(m[3]);
      const rawSt = String(item.status || 'Present').trim().toUpperCase();
      const code = rawSt.startsWith('A') ? 'A' : (rawSt.startsWith('L') ? 'L' : 'P');
      if (!byMonth.has(monthName)) byMonth.set(monthName, []);
      byMonth.get(monthName).push({
        admission_no: admNo,
        day_num: dayNum,
        status: code,
        remarks: 'Teacher Portal',
      });
    }
    let imported = 0;
    for (const [monthName, monthEntries] of byMonth.entries()) {
      const res = attendanceQueries.saveMonthlyStudentAttendance(db, {
        session,
        month_name: monthName,
        entries: monthEntries,
      });
      imported += Number(res?.saved || 0);
    }
    return { ok: true, imported, message: `Imported ${imported} attendance record(s) from ${cfg.portalUrl}.` };
  } finally {
    client.close();
  }
}

let syncTimer = null;
let syncRunning = false;
let pullRunning = false;
let pullIntervalHandle = null;

function schedulePortalSync(db, userDataDir, delayMs = 2500) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    syncTimer = null;
    if (syncRunning) return;
    syncRunning = true;
    try {
      await deployAndSyncPortal(db, userDataDir);
    } catch {
      // Silently ignore when offline
    } finally {
      syncRunning = false;
    }
  }, delayMs);
}

async function pullTeacherAttendanceSafe(db, userDataDir) {
  if (pullRunning) return { ok: false, skipped: true };
  pullRunning = true;
  try {
    return await pullTeacherAttendance(db, userDataDir);
  } catch {
    return { ok: false, imported: 0 };
  } finally {
    pullRunning = false;
  }
}

function startAutoAttendancePull(db, userDataDir, intervalMs = 20000) {
  if (pullIntervalHandle) return;
  setTimeout(() => {
    pullTeacherAttendanceSafe(db, userDataDir);
  }, 5000);
  pullIntervalHandle = setInterval(() => {
    pullTeacherAttendanceSafe(db, userDataDir);
  }, intervalMs);
}

module.exports = {
  loadConfig,
  saveConfig,
  deployAndSyncPortal,
  pullTeacherAttendance,
  pullTeacherAttendanceSafe,
  schedulePortalSync,
  startAutoAttendancePull,
};
