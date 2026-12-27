const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const ftp = require('basic-ftp');
const attendanceQueries = require('./attendance-queries.cjs');
const studentQueries = require('./student-queries.cjs');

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

  const allClasses = db.queryAll("SELECT class_name, section FROM classes ORDER BY id ASC") || [];
  const classNames = Array.from(new Set(allClasses.map((c) => c.class_name).filter(Boolean)));
  const sectionNames = Array.from(new Set(allClasses.map((c) => c.section).filter(Boolean)));
  if (sectionNames.length === 0) sectionNames.push('A');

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
    admin_user: String(settings.admin_name || 'Admin'),
    admin_pin: String(settings.security_pin || '1234'),
    classes_list: classNames,
    sections_list: sectionNames,
    students: studentRecords,
  };
}

function generatePhpPortalHtml() {
  return `<?php
session_start();
$dataFile = __DIR__ . '/school_portal_data.json';
$attFile  = __DIR__ . '/teacher_attendance.json';
$admFile  = __DIR__ . '/pending_admissions.json';
$msgFile  = __DIR__ . '/portal_messages.json';
$voiceDir = __DIR__ . '/portal_voices';
$data = file_exists($dataFile) ? json_decode(file_get_contents($dataFile), true) : null;
$schoolName = $data['school']['name'] ?? 'School Management Pro';
$session    = $data['school']['session'] ?? '2026-2027';
$address    = $data['school']['address'] ?? '';
$phone      = $data['school']['phone'] ?? '';
$currency   = $data['school']['currency'] ?? 'Rs.';
$teacherPin = $data['teacher_pin'] ?? '4321';
$adminUser  = $data['admin_user'] ?? 'Admin';
$adminPin   = $data['admin_pin'] ?? '1234';
$classesList = $data['classes_list'] ?? [];
$sectionsList = $data['sections_list'] ?? ['A'];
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
  } elseif ($action === 'admin_login') {
    $u = trim($_POST['admin_user'] ?? '');
    $p = trim($_POST['admin_pin'] ?? '');
    if (strcasecmp($u, $adminUser) === 0 && $p === $adminPin) {
      $_SESSION['role'] = 'admin';
    } elseif ($p === $adminPin && $u === '') {
      $_SESSION['role'] = 'admin';
    } else {
      $err = 'Invalid Admin username or password.';
    }
  } elseif ($action === 'add_student_admission' && ($_SESSION['role'] ?? '') === 'admin') {
    $sName = trim($_POST['name'] ?? '');
    $fName = trim($_POST['father_name'] ?? '');
    $cls   = trim($_POST['class_name'] ?? '');
    if ($sName === '' || $fName === '' || $cls === '') {
      $err = 'Student Name, Father Name, and Class are required.';
    } else {
      $queue = file_exists($admFile) ? json_decode(file_get_contents($admFile), true) : [];
      if (!is_array($queue)) $queue = [];
      $reqId = uniqid('adm_');
      $photoRel = '';
      if (!empty($_FILES['photo']['tmp_name']) && is_uploaded_file($_FILES['photo']['tmp_name'])) {
        $photoDir = __DIR__ . '/portal_photos';
        if (!is_dir($photoDir)) @mkdir($photoDir, 0755, true);
        $fsize = intval($_FILES['photo']['size'] ?? 0);
        if ($fsize > 0 && $fsize <= 5 * 1024 * 1024) {
          $ext = strtolower(pathinfo($_FILES['photo']['name'] ?? 'photo.jpg', PATHINFO_EXTENSION));
          if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'])) $ext = 'jpg';
          $fname = $reqId . '.' . $ext;
          if (@move_uploaded_file($_FILES['photo']['tmp_name'], $photoDir . '/' . $fname)) {
            $photoRel = 'portal_photos/' . $fname;
          }
        }
      }
      $prevInsts = [];
      if (trim($_POST['prev_education'] ?? '') !== '' || trim($_POST['prev_board'] ?? '') !== '') {
        $prevInsts[] = [
          'education' => trim($_POST['prev_education'] ?? ''),
          'adm_no' => trim($_POST['prev_adm_no'] ?? ''),
          'year' => trim($_POST['prev_year'] ?? ''),
          'board' => trim($_POST['prev_board'] ?? ''),
          'grade' => trim($_POST['prev_grade'] ?? ''),
          't_marks' => trim($_POST['prev_t_marks'] ?? ''),
          'obt_marks' => trim($_POST['prev_obt_marks'] ?? ''),
          'per' => trim($_POST['prev_per'] ?? ''),
        ];
      }
      $siblingsArr = [];
      $sibNames = $_POST['sib_name'] ?? [];
      $sibClasses = $_POST['sib_class'] ?? [];
      $sibSchools = $_POST['sib_school'] ?? [];
      if (is_array($sibNames)) {
        for ($si = 0; $si < count($sibNames); $si++) {
          $sn = trim($sibNames[$si] ?? '');
          if ($sn !== '') {
            $siblingsArr[] = [
              'name' => $sn,
              'class_name' => trim($sibClasses[$si] ?? ''),
              'school' => trim($sibSchools[$si] ?? '') ?: $schoolName,
            ];
          }
        }
      }
      $queue[] = [
        'req_id' => $reqId,
        'photo_rel' => $photoRel,
        'adm_date' => trim($_POST['adm_date'] ?? date('Y-m-d')) ?: date('Y-m-d'),
        'adm_class' => trim($_POST['adm_class'] ?? '') ?: $cls,
        'class_name' => $cls,
        'section' => trim($_POST['section'] ?? 'A') ?: 'A',
        'level' => trim($_POST['level'] ?? ''),
        'family_no' => trim($_POST['family_no'] ?? ''),
        'medium' => trim($_POST['medium'] ?? 'English'),
        'group_name' => trim($_POST['group_name'] ?? ''),
        'form_no' => trim($_POST['form_no'] ?? ''),
        'status' => trim($_POST['status'] ?? 'Active') ?: 'Active',
        'name' => $sName,
        'dob' => trim($_POST['dob'] ?? ''),
        'place_of_birth' => trim($_POST['place_of_birth'] ?? ''),
        'b_form_nic' => trim($_POST['b_form_nic'] ?? ''),
        'gender' => trim($_POST['gender'] ?? 'Female') ?: 'Female',
        'blood_group' => trim($_POST['blood_group'] ?? ''),
        'religion' => trim($_POST['religion'] ?? 'Islam'),
        'mobile' => trim($_POST['mobile'] ?? ''),
        'whatsapp_no' => trim($_POST['whatsapp_no'] ?? '') ?: trim($_POST['mobile'] ?? ''),
        'home_tel' => trim($_POST['home_tel'] ?? ''),
        'email' => trim($_POST['email'] ?? ''),
        'address' => trim($_POST['address'] ?? ''),
        'medical_problem' => trim($_POST['medical_problem'] ?? ''),
        'reference_by' => trim($_POST['reference_by'] ?? ''),
        'sponsor_by' => trim($_POST['sponsor_by'] ?? ''),
        'father_name' => $fName,
        'father_nic' => trim($_POST['father_nic'] ?? ''),
        'occupation' => trim($_POST['occupation'] ?? ''),
        'father_income' => trim($_POST['father_income'] ?? ''),
        'father_office_tel' => trim($_POST['father_office_tel'] ?? ''),
        'mother_name' => trim($_POST['mother_name'] ?? ''),
        'mother_nic' => trim($_POST['mother_nic'] ?? ''),
        'mother_mobile' => trim($_POST['mother_mobile'] ?? ''),
        'mother_occ' => trim($_POST['mother_occ'] ?? ''),
        'mother_income' => trim($_POST['mother_income'] ?? ''),
        'mother_email' => trim($_POST['mother_email'] ?? ''),
        'emergency_name' => trim($_POST['emergency_name'] ?? ''),
        'emergency_mobile' => trim($_POST['emergency_mobile'] ?? ''),
        'prev_institutions_json' => json_encode($prevInsts),
        'siblings_json' => json_encode($siblingsArr),
        'required_docs' => trim($_POST['required_docs'] ?? ''),
        'tuition_fee' => floatval($_POST['tuition_fee'] ?? 0),
        'discount' => abs(floatval($_POST['discount'] ?? 0)),
        'admission_fee' => floatval($_POST['admission_fee'] ?? 0),
        'annual_exam_charges' => floatval($_POST['annual_exam_charges'] ?? 0),
        'annual_science_charges' => floatval($_POST['annual_science_charges'] ?? 0),
        'submitted_at' => date('Y-m-d H:i:s'),
        'imported' => false,
        'assigned_adm_no' => null,
      ];
      file_put_contents($admFile, json_encode($queue, JSON_PRETTY_PRINT));
      $msg = 'Student "' . htmlspecialchars($sName) . '" saved! It will sync automatically into School Management Pro.';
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
    <div class="card" style="margin-top:16px;border-color:#c7d2fe;background:linear-gradient(135deg,#ffffff 0%,#eef2ff 100%);">
      <h2 style="margin:0 0 4px;font-size:17px;color:#312e81;">Admin Login</h2>
      <p style="margin:0 0 12px;font-size:12px;color:var(--muted);">Fill out new student admission / entry forms directly from your mobile and save automatically into the school software.</p>
      <form method="post" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;align-items:end;">
        <input type="hidden" name="action" value="admin_login" />
        <div>
          <label style="margin-top:0;">Admin Username</label>
          <input name="admin_user" placeholder="Admin" />
        </div>
        <div>
          <label style="margin-top:0;">Admin Password / PIN</label>
          <input type="password" name="admin_pin" required placeholder="Enter Admin Password" />
        </div>
        <div>
          <button type="submit" class="btn" style="width:100%;background:#312e81;">Open Admin Login</button>
        </div>
      </form>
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
  <?php elseif ($role === 'admin'):
    $admQueue = file_exists($admFile) ? json_decode(file_get_contents($admFile), true) : [];
    if (!is_array($admQueue)) $admQueue = [];
    $allClsOpts = !empty($classesList) ? $classesList : array_values(array_unique(array_filter(array_map(fn($s) => $s['class_name'] ?? '', $students))));
    sort($allClsOpts);
  ?>
    <div class="card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
        <div>
          <h2 style="margin:0;font-size:18px;color:#312e81;">Admin Login — Mobile Student Entry Form</h2>
          <div style="font-size:12px;color:#64748b;">Submitted students automatically sync into <b>School Management Pro</b> within seconds.</div>
        </div>
        <div class="badge b-blue">Total Enrolled: <?php echo count($students); ?></div>
      </div>

      <form method="post" enctype="multipart/form-data">
        <input type="hidden" name="action" value="add_student_admission" />

        <!-- Photo Upload -->
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:12px;border:1px dashed #94a3b8;border-radius:12px;background:#f8fafc;margin-bottom:14px;">
          <div id="admPhotoPreview" style="width:74px;height:86px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;color:#64748b;overflow:hidden;flex-shrink:0;">Photo</div>
          <div style="flex:1;min-width:200px;">
            <label style="margin:0 0 4px;font-weight:700;color:#1e293b;">Student Picture (Camera or Gallery)</label>
            <input type="file" name="photo" accept="image/*" capture="user" onchange="var f=this.files&&this.files[0];if(f){var r=new FileReader();r.onload=function(e){document.getElementById('admPhotoPreview').innerHTML='<img src=\''+e.target.result+'\' style=\'width:100%;height:100%;object-fit:cover;\' />';};r.readAsDataURL(f);}" style="padding:6px;background:#fff;" />
            <div style="font-size:11px;color:#64748b;margin-top:3px;">JPG, PNG, or WEBP (max 5 MB). Saved directly with the student's Admission No.</div>
          </div>
        </div>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:10px 0 8px;text-transform:uppercase;letter-spacing:0.5px;">For Office Use Only</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
          <div><label style="margin-top:0;">Admission Date</label><input type="date" name="adm_date" value="<?php echo date('Y-m-d'); ?>" /></div>
          <div>
            <label style="margin-top:0;">Current Class *</label>
            <?php if (!empty($allClsOpts)): ?>
              <select name="class_name" required>
                <option value="">Select Class</option>
                <?php foreach ($allClsOpts as $c): ?>
                  <option value="<?php echo htmlspecialchars($c); ?>"><?php echo htmlspecialchars($c); ?></option>
                <?php endforeach; ?>
              </select>
            <?php else: ?>
              <input name="class_name" required placeholder="e.g. Play Group, Nursery" />
            <?php endif; ?>
          </div>
          <div><label style="margin-top:0;">Admitted Class</label><input name="adm_class" placeholder="Same as current if blank" /></div>
          <div>
            <label style="margin-top:0;">Section</label>
            <select name="section">
              <?php foreach ($sectionsList as $sec): ?>
                <option value="<?php echo htmlspecialchars($sec); ?>"><?php echo htmlspecialchars($sec); ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <div><label style="margin-top:0;">Level</label><input name="level" placeholder="Pre-Primary / Primary / High" /></div>
          <div><label style="margin-top:0;">Family No.</label><input name="family_no" placeholder="For sibling linking" /></div>
          <div><label style="margin-top:0;">Medium</label><select name="medium"><option value="English">English</option><option value="Urdu">Urdu</option></select></div>
          <div><label style="margin-top:0;">Group</label><input name="group_name" placeholder="Science / Arts / General" /></div>
          <div><label style="margin-top:0;">Form No.</label><input name="form_no" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Student Status</label><select name="status"><option value="Active">Active</option><option value="Inactive">Inactive</option></select></div>
        </div>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.5px;">Student's Bio Data</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
          <div><label style="margin-top:0;">Student's Name *</label><input name="name" required placeholder="Full Name" /></div>
          <div><label style="margin-top:0;">Date of Birth</label><input type="date" name="dob" /></div>
          <div><label style="margin-top:0;">Place of Birth</label><input name="place_of_birth" placeholder="City" /></div>
          <div><label style="margin-top:0;">B-Form No.</label><input name="b_form_nic" placeholder="35202-1234567-1" /></div>
          <div><label style="margin-top:0;">Gender</label><select name="gender"><option value="Female">Female</option><option value="Male">Male</option></select></div>
          <div><label style="margin-top:0;">Blood Group</label><input name="blood_group" placeholder="e.g. B+" /></div>
          <div><label style="margin-top:0;">Religion</label><input name="religion" value="Islam" /></div>
          <div><label style="margin-top:0;">Cell # For SMS *</label><input name="mobile" required inputmode="tel" placeholder="0300-1234567" /></div>
          <div><label style="margin-top:0;">WhatsApp No.</label><input name="whatsapp_no" inputmode="tel" placeholder="Same as mobile if blank" /></div>
          <div><label style="margin-top:0;">Home Tel #</label><input name="home_tel" inputmode="tel" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Email</label><input type="email" name="email" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Medical Problem</label><input name="medical_problem" placeholder="None" /></div>
          <div><label style="margin-top:0;">Reference By</label><input name="reference_by" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Sponsor By</label><input name="sponsor_by" placeholder="Optional" /></div>
          <div style="grid-column:1 / -1;"><label style="margin-top:0;">Home Address</label><input name="address" placeholder="House, Street, Area, City" /></div>
        </div>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.5px;">Father's Information</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
          <div><label style="margin-top:0;">Father's Name *</label><input name="father_name" required placeholder="Father's Full Name" /></div>
          <div><label style="margin-top:0;">Father's NIC</label><input name="father_nic" placeholder="35202-1234567-1" /></div>
          <div><label style="margin-top:0;">Occupation</label><input name="occupation" placeholder="Business / Job" /></div>
          <div><label style="margin-top:0;">Monthly Income</label><input name="father_income" inputmode="numeric" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Office / Res. Tel</label><input name="father_office_tel" inputmode="tel" placeholder="Optional" /></div>
        </div>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.5px;">Mother's Information</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
          <div><label style="margin-top:0;">Mother's Name</label><input name="mother_name" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Mother's NIC</label><input name="mother_nic" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Mother's Cell #</label><input name="mother_mobile" inputmode="tel" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Occupation</label><input name="mother_occ" placeholder="Housewife / Job" /></div>
          <div><label style="margin-top:0;">Monthly Income</label><input name="mother_income" inputmode="numeric" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Email</label><input type="email" name="mother_email" placeholder="Optional" /></div>
        </div>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.5px;">Emergency Contact &amp; Previous Institution</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
          <div><label style="margin-top:0;">Emergency Contact Name</label><input name="emergency_name" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Emergency Mobile No.</label><input name="emergency_mobile" inputmode="tel" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Prev. Education / Class</label><input name="prev_education" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Prev. Admission No.</label><input name="prev_adm_no" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Prev. Year</label><input name="prev_year" placeholder="e.g. 2025" /></div>
          <div><label style="margin-top:0;">Board / Institution</label><input name="prev_board" placeholder="Previous School" /></div>
          <div><label style="margin-top:0;">Grade</label><input name="prev_grade" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Total Marks</label><input name="prev_t_marks" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Obtained Marks</label><input name="prev_obt_marks" placeholder="Optional" /></div>
          <div><label style="margin-top:0;">Percentage %</label><input name="prev_per" placeholder="Optional" /></div>
        </div>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.5px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
          <span>Brother / Sister Studying (Link Sibling)</span>
          <button type="button" onclick="toggleSibLinker()" style="background:#38bdf8;color:#0f172a;border:none;border-radius:6px;padding:3px 10px;font-size:11px;font-weight:800;cursor:pointer;">
            + Link Existing Sibling
          </button>
        </div>

        <div id="sibLinkerBox" style="display:none;padding:10px;border:1px solid #93c5fd;background:#eff6ff;border-radius:10px;margin-bottom:10px;">
          <label style="margin:0 0 4px;font-weight:700;color:#1e3a8a;">Search by Admission No., Family No., Student Name, Father's Name, CNIC or Mobile</label>
          <input type="text" id="sibSearchInput" oninput="filterSiblings(this.value)" placeholder="e.g. Ali, 0437, 35202, 0300..." style="background:#fff;" />
          <div id="sibResults" style="margin-top:8px;max-height:210px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;"></div>
        </div>

        <div style="display:grid;grid-template-columns:1fr;gap:6px;margin-bottom:8px;">
          <?php for ($si = 0; $si < 4; $si++): ?>
            <div style="display:grid;grid-template-columns:2fr 1fr 2fr;gap:6px;">
              <input name="sib_name[]" id="sib_name_<?php echo $si; ?>" placeholder="Sibling <?php echo $si + 1; ?> Name" />
              <input name="sib_class[]" id="sib_class_<?php echo $si; ?>" placeholder="Class" />
              <input name="sib_school[]" id="sib_school_<?php echo $si; ?>" placeholder="School Name" />
            </div>
          <?php endfor; ?>
        </div>

        <script>
        var _portalStudents = <?php echo json_encode(array_map(function($st) {
          return [
            'adm' => intval($st['admission_no'] ?? 0),
            'name' => $st['name'] ?? '',
            'father' => $st['father_name'] ?? '',
            'cls' => trim(($st['class_name'] ?? '') . ' ' . ($st['section'] ?? '')),
            'fam' => $st['family_no'] ?? '',
            'mobile' => $st['mobile'] ?? '',
            'wa' => $st['whatsapp_no'] ?? '',
            'nic' => $st['father_nic'] ?? ($st['b_form_nic'] ?? ''),
            'addr' => $st['address'] ?? '',
          ];
        }, $students)); ?>;
        var _schoolTitle = <?php echo json_encode($schoolName); ?>;

        function toggleSibLinker() {
          var box = document.getElementById('sibLinkerBox');
          box.style.display = (box.style.display === 'none' || !box.style.display) ? 'block' : 'none';
          if (box.style.display === 'block') {
            var inp = document.getElementById('sibSearchInput');
            inp.focus();
            filterSiblings(inp.value);
          }
        }

        function filterSiblings(q) {
          var wrap = document.getElementById('sibResults');
          q = (q || '').trim().toLowerCase();
          var hits = _portalStudents.filter(function(s) {
            if (!q) return true;
            return (String(s.adm) + ' ' + s.name + ' ' + s.father + ' ' + s.fam + ' ' + s.mobile + ' ' + s.nic).toLowerCase().indexOf(q) !== -1;
          }).slice(0, 15);
          if (!hits.length) {
            wrap.innerHTML = '<div style="font-size:12px;color:#64748b;padding:4px;">No matching student found.</div>';
            return;
          }
          wrap.innerHTML = hits.map(function(s, idx) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;background:#fff;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">'
              + '<div><b>#' + s.adm + ' ' + s.name.replace(/</g,'&lt;') + '</b> <span style="color:#475569;">(' + s.cls.replace(/</g,'&lt;') + ')</span>'
              + '<div style="font-size:11px;color:#64748b;">Father: ' + (s.father || '—').replace(/</g,'&lt;') + ' &bull; Family: <b>' + (s.fam || 'None').replace(/</g,'&lt;') + '</b> &bull; ' + (s.mobile || '').replace(/</g,'&lt;') + '</div></div>'
              + '<button type="button" onclick="linkSiblingByAdm(' + s.adm + ')" style="background:#059669;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">Link</button>'
              + '</div>';
          }).join('');
        }

        function linkSiblingByAdm(adm) {
          var s = _portalStudents.find(function(x) { return x.adm === adm; });
          if (!s) return;
          var famCode = (s.fam && s.fam.trim()) ? s.fam.trim() : ('ADM-' + s.adm);
          var setIf = function(name, val) {
            if (!val) return;
            var el = document.querySelector('[name="' + name + '"]');
            if (el && (!el.value || name === 'family_no')) el.value = val;
          };
          setIf('family_no', famCode);
          setIf('father_name', s.father);
          setIf('father_nic', s.nic);
          setIf('mobile', s.mobile);
          setIf('whatsapp_no', s.wa || s.mobile);
          setIf('address', s.addr);
          for (var i = 0; i < 4; i++) {
            var nEl = document.getElementById('sib_name_' + i);
            if (!nEl) continue;
            if (nEl.value.trim() === s.name.trim()) break;
            if (!nEl.value.trim()) {
              nEl.value = s.name;
              document.getElementById('sib_class_' + i).value = s.cls;
              document.getElementById('sib_school_' + i).value = _schoolTitle;
              break;
            }
          }
          var box = document.getElementById('sibLinkerBox');
          if (box) box.style.display = 'none';
          alert('Linked with #' + s.adm + ' ' + s.name + ' (Family No: ' + famCode + ').');
        }
        </script>

        <div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:5px 10px;border-radius:6px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:0.5px;">Fee Details &amp; Required Documents</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;">
          <div><label style="margin-top:0;">Monthly Tuition Fee</label><input type="number" name="tuition_fee" min="0" step="1" placeholder="0" /></div>
          <div><label style="margin-top:0;">Discount / Subsidy</label><input type="number" name="discount" min="0" step="1" placeholder="0" /></div>
          <div><label style="margin-top:0;">Admission Fee</label><input type="number" name="admission_fee" min="0" step="1" placeholder="0" /></div>
          <div><label style="margin-top:0;">Annual Exam Charges</label><input type="number" name="annual_exam_charges" min="0" step="1" placeholder="0" /></div>
          <div><label style="margin-top:0;">Annual Science Charges</label><input type="number" name="annual_science_charges" min="0" step="1" placeholder="0" /></div>
          <div style="grid-column:1 / -1;"><label style="margin-top:0;">Required Documents / Notes</label><input name="required_docs" placeholder="1. Photos  2. B-Form copy  3. Father CNIC copy  4. Leaving Certificate" /></div>
        </div>

        <button type="submit" class="btn btn-green" style="margin-top:16px;width:100%;font-size:15px;padding:12px;">
          + Save Full Student Entry to Software
        </button>
      </form>
    </div>

    <div class="card">
      <h3 style="margin:0 0 8px;font-size:16px;color:#312e81;">Recent Mobile Submissions (<?php echo count($admQueue); ?>)</h3>
      <?php if (empty($admQueue)): ?>
        <div style="font-size:13px;color:#64748b;">No mobile student entries submitted yet.</div>
      <?php else: ?>
        <div class="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Submitted</th>
                <th>Student Name</th>
                <th>Father's Name</th>
                <th>Class</th>
                <th>Mobile</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <?php foreach (array_reverse($admQueue) as $aq): ?>
                <tr>
                  <td style="font-size:11px;color:#64748b;"><?php echo htmlspecialchars($aq['submitted_at'] ?? ''); ?></td>
                  <td><b><?php echo htmlspecialchars($aq['name'] ?? ''); ?></b></td>
                  <td><?php echo htmlspecialchars($aq['father_name'] ?? ''); ?></td>
                  <td><?php echo htmlspecialchars(($aq['class_name'] ?? '') . ' ' . ($aq['section'] ?? '')); ?></td>
                  <td><?php echo htmlspecialchars($aq['mobile'] ?? ''); ?></td>
                  <td>
                    <?php if (!empty($aq['imported'])): ?>
                      <span class="badge b-green">Saved (Adm #<?php echo intval($aq['assigned_adm_no'] ?? 0); ?>)</span>
                    <?php else: ?>
                      <span class="badge b-amber">Pending Sync</span>
                    <?php endif; ?>
                  </td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      <?php endif; ?>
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

    // Also pull pending mobile student entries submitted via Admin Login
    let admissionsImported = 0;
    const tmpAdmFile = path.join(userDataDir, 'tmp_pending_admissions.json');
    try {
      await client.downloadTo(tmpAdmFile, 'pending_admissions.json');
      const admRaw = fs.readFileSync(tmpAdmFile, 'utf8');
      try { fs.unlinkSync(tmpAdmFile); } catch {}
      const admQueue = JSON.parse(admRaw || '[]');
      if (Array.isArray(admQueue)) {
        let queueChanged = false;
        for (const req of admQueue) {
          if (!req || req.imported) continue;
          const sName = String(req.name || '').trim();
          const fName = String(req.father_name || '').trim();
          const cls = String(req.class_name || '').trim();
          if (!sName || !fName || !cls) continue;

          const maxRow = db.queryOne('SELECT COALESCE(MAX(CAST(admission_no AS INTEGER)), 0) as maxNo FROM students');
          const nextAdm = (Number(maxRow?.maxNo) || 0) + 1;
          const discVal = Math.abs(Number(req.discount) || 0);
          let localPhotoPath = '';
          if (req.photo_rel) {
            try {
              const photosDir = path.join(path.dirname(db.getDbPath()), 'photos');
              fs.mkdirSync(photosDir, { recursive: true });
              const ext = path.extname(String(req.photo_rel)) || '.jpg';
              const destPhoto = path.join(photosDir, `${nextAdm}${ext}`);
              await client.downloadTo(destPhoto, String(req.photo_rel));
              localPhotoPath = destPhoto;
            } catch {}
          }
          studentQueries.createStudent(db, {
            admission_no: nextAdm,
            sr_no: nextAdm,
            adm_date: String(req.adm_date || new Date().toISOString().slice(0, 10)).trim(),
            adm_class: String(req.adm_class || cls).trim() || cls,
            class_name: cls,
            section: String(req.section || 'A').trim() || 'A',
            level: String(req.level || '').trim(),
            family_no: String(req.family_no || '').trim(),
            medium: String(req.medium || 'English').trim(),
            group_name: String(req.group_name || '').trim(),
            form_no: String(req.form_no || '').trim(),
            status: String(req.status || 'Active').trim() || 'Active',
            name: sName,
            dob: String(req.dob || '').trim(),
            place_of_birth: String(req.place_of_birth || '').trim(),
            b_form_nic: String(req.b_form_nic || req.father_nic || '').trim(),
            gender: String(req.gender || 'Female').trim() || 'Female',
            blood_group: String(req.blood_group || '').trim(),
            religion: String(req.religion || 'Islam').trim(),
            mobile: String(req.mobile || '').trim(),
            whatsapp_no: String(req.whatsapp_no || req.mobile || '').trim(),
            home_tel: String(req.home_tel || '').trim(),
            email: String(req.email || '').trim(),
            address: String(req.address || '').trim(),
            medical_problem: String(req.medical_problem || '').trim(),
            reference_by: String(req.reference_by || '').trim(),
            sponsor_by: String(req.sponsor_by || '').trim(),
            father_name: fName,
            father_nic: String(req.father_nic || '').trim(),
            occupation: String(req.occupation || '').trim(),
            father_income: String(req.father_income || '').trim(),
            father_office_tel: String(req.father_office_tel || '').trim(),
            mother_name: String(req.mother_name || '').trim(),
            mother_nic: String(req.mother_nic || '').trim(),
            mother_mobile: String(req.mother_mobile || '').trim(),
            mother_occ: String(req.mother_occ || '').trim(),
            mother_income: String(req.mother_income || '').trim(),
            mother_email: String(req.mother_email || '').trim(),
            emergency_name: String(req.emergency_name || '').trim(),
            emergency_mobile: String(req.emergency_mobile || '').trim(),
            prev_institutions_json: String(req.prev_institutions_json || '[]'),
            siblings_json: String(req.siblings_json || '[]'),
            required_docs: String(req.required_docs || '').trim(),
            photo_path: localPhotoPath,
            tuition_fee: Number(req.tuition_fee) || 0,
            discount: discVal > 0 ? -discVal : 0,
            admission_fee: Number(req.admission_fee) || 0,
            annual_exam_charges: Number(req.annual_exam_charges) || 0,
            annual_science_charges: Number(req.annual_science_charges) || 0,
            session,
          });
          req.imported = true;
          req.assigned_adm_no = nextAdm;
          req.imported_at = new Date().toISOString();
          admissionsImported++;
          queueChanged = true;
        }
        if (queueChanged) {
          const outStream = Readable.from([JSON.stringify(admQueue, null, 2)]);
          await client.uploadFrom(outStream, 'pending_admissions.json');
          schedulePortalSync(db, userDataDir, 3000);
        }
      }
    } catch {
      try { if (fs.existsSync(tmpAdmFile)) fs.unlinkSync(tmpAdmFile); } catch {}
    }

    const parts = [];
    if (imported > 0) parts.push(`${imported} attendance record(s)`);
    if (admissionsImported > 0) parts.push(`${admissionsImported} new student(s)`);
    const summary = parts.length > 0
      ? `Imported ${parts.join(' and ')} from ${cfg.portalUrl}.`
      : `Synced with ${cfg.portalUrl} (no new records).`;
    return { ok: true, imported, admissionsImported, message: summary };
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
