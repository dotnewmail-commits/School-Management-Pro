import React, { useEffect, useState } from 'react';
import { FileText, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { Student } from '../types';
import { PageSetupBar } from '../components/PageSetupBar';
import { OfficialSignature, useSchoolBranding } from '../components/OfficialSignature';
import { buildStudentDocTitle } from '../utils/printTitle';

type CertMode = 'slc' | 'char1' | 'char2' | 'birth' | 'letter';
type TitleMode = 'print_title' | 'not_print_title' | 'print_empty';
type SlcTemplate = 'classic' | 'modern';

function formatLongDate(val?: string) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function schoolInitials(name?: string) {
  const words = (name || 'Native School').trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0].toUpperCase()).join('');
}

export const Certificates: React.FC = () => {
  const branding = useSchoolBranding();
  const [mode, setMode] = useState<CertMode>('slc');
  const [slcTemplate, setSlcTemplate] = useState<SlcTemplate>('modern');
  const [titleMode, setTitleMode] = useState<TitleMode>('print_title');
  const [searchField, setSearchField] = useState('Admission No.');
  const [searchVal, setSearchVal] = useState('');
  const [student, setStudent] = useState<Student | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  // SLC & Character fields
  const [serialNo, setSerialNo] = useState('1');
  const [regNo, setRegNo] = useState('');
  const [leavingDate, setLeavingDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [character, setCharacter] = useState('Good');
  const [extraCurr, setExtraCurr] = useState('');
  const [attTotal, setAttTotal] = useState('0');
  const [attOutOf, setAttOutOf] = useState('0');
  const [appearedIn, setAppearedIn] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [obtMarks, setObtMarks] = useState('0');
  const [totMarks, setTotMarks] = useState('0');
  const [grade, setGrade] = useState('');
  const [duesPaidUpto, setDuesPaidUpto] = useState('');
  const [preparedBy, setPreparedBy] = useState('');
  const [remarks, setRemarks] = useState('');

  // Letter Head state
  const [letters, setLetters] = useState<{ id: number; refNo: string; date: string; body: string }[]>([
    { id: 1, refNo: 'PSE 001', date: '06 May 2025', body: 'WHOM IT MAY CONCERN\nThis is to certify that...' },
  ]);
  const [letterRef, setLetterRef] = useState('PSE 002');
  const [letterDate, setLetterDate] = useState(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }));
  const [letterBody, setLetterBody] = useState('Subject:\n\n');

  useEffect(() => {
    window.api.listStudents({ status: 'All' }).then((list) => {
      if (list.length > 0 && !student) setStudent(list[0]);
    });
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = await window.api.findStudentByField({ field: searchField, value: searchVal });
    if (list.length > 0) setStudent(list[0]);
  };

  const s = titleMode === 'print_empty' ? ({} as any) : (student || ({} as any));
  const pct = Number(totMarks) > 0 ? ((Number(obtMarks) / Number(totMarks)) * 100).toFixed(2) : '0.00';

  if (previewOpen) {
    const showHeader = titleMode === 'print_title';
    const certLabel =
      mode === 'slc' ? 'School Leaving Certificate' :
      mode === 'char1' ? 'Character Certificate' :
      mode === 'char2' ? 'Character Certificate 2' :
      mode === 'birth' ? 'Birth Certificate' :
      `Letterhead ${letterRef}`;
    const docTitle = mode === 'letter'
      ? certLabel
      : buildStudentDocTitle(titleMode === 'print_empty' ? null : student, certLabel, `Empty - ${certLabel}`);
    return (
      <div className="space-y-4">
        <PageSetupBar
          title="Certificate / Letter Print Preview"
          documentTitle={docTitle}
          pdfMeta={{
            doc_type: mode === 'slc' ? 'LEAVING_CERTIFICATE' : mode.toUpperCase(),
            admission_no: student?.admission_no || 0,
            session: branding?.session || '2026-2027',
            payload: { titleMode, slcTemplate },
          }}
          onClose={() => setPreviewOpen(false)}
        />

        {mode === 'letter' ? (
          <div className="bg-white max-w-[780px] mx-auto p-8 text-black text-xs border border-slate-300">
            <div className="flex items-start gap-4 mb-4">
              <img src="/api/asset/mono.jpg" alt="Logo" className="w-14 h-14 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div className="flex-1 text-center">
                <div className="text-lg font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
                <div className="text-xs font-semibold">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
                <div className="text-[11px]">{branding?.principal_name || branding?.admin_name || 'Maryam Zaheer'}</div>
              </div>
            </div>
            <div className="border-2 border-black p-6 min-h-[560px] flex flex-col justify-between">
              <div>
                <div className="flex justify-between font-bold text-xs mb-8">
                  <span>Ref No. <span className="underline px-2">{letterRef}</span></span>
                  <span>Dated: <span className="underline px-2">{letterDate}</span></span>
                </div>
                <div className="whitespace-pre-wrap text-sm leading-7 font-medium">{letterBody}</div>
              </div>
              <div className="flex justify-between items-end pt-8 text-[11px]">
                <span>Issued Date &amp; time: {new Date().toLocaleString()}</span>
                <OfficialSignature role="principal" showStamp />
              </div>
            </div>
          </div>
        ) : mode === 'slc' ? (
          <div className="slc-a4-wrap space-y-3">
            <div className="max-w-[210mm] mx-auto flex items-center justify-end gap-2 text-xs no-print">
              <span className="font-semibold text-slate-600">SLC Design:</span>
              <button
                onClick={() => setSlcTemplate('classic')}
                className={`px-3 py-1 rounded-lg border font-semibold ${slcTemplate === 'classic' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700'}`}
              >
                Design 1 (Classic A4)
              </button>
              <button
                onClick={() => setSlcTemplate('modern')}
                className={`px-3 py-1 rounded-lg border font-semibold ${slcTemplate === 'modern' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700'}`}
              >
                Design 2 (Modern A4)
              </button>
            </div>
            {slcTemplate === 'modern' ? (
              <>
                <style>{`
                  @page { size: A4 portrait; margin: 0; }
                  .slc-mod-sheet {
                    position: relative;
                    width: 210mm;
                    min-height: 290mm;
                    margin: 0 auto;
                    padding: 11mm 14mm 9mm;
                    overflow: hidden;
                    background: #fff;
                    color: #263849;
                    font-family: "Aptos", "Segoe UI", Arial, sans-serif;
                    box-shadow: 0 18px 55px rgba(21, 39, 56, 0.15);
                    box-sizing: border-box;
                  }
                  .slc-mod-top-accent {
                    position: absolute;
                    inset: 0 0 auto;
                    height: 5px;
                    background: linear-gradient(90deg, #17324d 0 72%, #c49a55 72% 100%);
                  }
                  .slc-mod-masthead {
                    display: grid;
                    grid-template-columns: 24mm 1fr 21mm;
                    gap: 5mm;
                    align-items: center;
                    padding: 1mm 0 6mm;
                    border-bottom: 1px solid #d9e0e6;
                  }
                  .slc-mod-crest {
                    width: 22mm;
                    height: 23mm;
                    display: grid;
                    place-items: center;
                    background: #f7f8fa;
                    border: 1px solid #e6ebef;
                    border-radius: 3px;
                  }
                  .slc-mod-crest img { width: 19mm; height: 20mm; object-fit: contain; }
                  .slc-mod-heading { text-align: center; }
                  .slc-mod-eyebrow, .slc-mod-kicker, .slc-mod-footer-label {
                    color: #c49a55;
                    font-size: 6.8pt;
                    font-weight: 800;
                    letter-spacing: 1.5px;
                  }
                  .slc-mod-heading h1 {
                    margin: 1.5mm 0 1mm;
                    color: #17324d;
                    font: 700 17pt/1.15 Georgia, "Times New Roman", serif;
                  }
                  .slc-mod-heading p { margin: 0; color: #718092; font-size: 8pt; }
                  .slc-mod-heading p span { padding: 0 5px; color: #c49a55; }
                  .slc-mod-mark {
                    width: 20mm;
                    height: 20mm;
                    display: grid;
                    align-content: center;
                    justify-items: center;
                    border: 1px solid #d8c39f;
                    border-radius: 50%;
                    color: #17324d;
                    font: 700 13pt Georgia, serif;
                    line-height: 1;
                  }
                  .slc-mod-mark small {
                    margin-top: 3px;
                    color: #c49a55;
                    font: 700 4.5pt Arial, sans-serif;
                    letter-spacing: .7px;
                  }
                  .slc-mod-title-band {
                    margin: 5mm 0 4.5mm;
                    padding: 4.5mm 6mm 4mm;
                    text-align: center;
                    background: #17324d;
                    color: white;
                    border-radius: 2px;
                  }
                  .slc-mod-kicker { color: #dfbd82; }
                  .slc-mod-title-band h2 {
                    margin: 1.2mm 0 1mm;
                    font: 700 18pt Georgia, "Times New Roman", serif;
                    letter-spacing: .1px;
                  }
                  .slc-mod-title-band p { margin: 0; color: #dce5ed; font-size: 8pt; }
                  .slc-mod-meta {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 4mm;
                    margin-bottom: 4.5mm;
                  }
                  .slc-mod-meta div {
                    display: flex;
                    justify-content: space-between;
                    gap: 2mm;
                    padding: 2.2mm 3mm;
                    background: #f5f7f9;
                    border-left: 2px solid #c49a55;
                  }
                  .slc-mod-meta span { color: #718092; font-size: 7pt; font-weight: 600; }
                  .slc-mod-meta strong { color: #17324d; font-size: 8pt; }
                  .slc-mod-section { margin: 0 0 4mm; }
                  .slc-mod-sec-head {
                    display: flex;
                    align-items: center;
                    gap: 2.5mm;
                    margin-bottom: 2.2mm;
                    padding-bottom: 1.2mm;
                    border-bottom: 1px solid #d9e0e6;
                  }
                  .slc-mod-sec-num {
                    display: grid;
                    place-items: center;
                    width: 6.5mm;
                    height: 6.5mm;
                    border-radius: 50%;
                    background: #f3eadb;
                    color: #98713a;
                    font-size: 7pt;
                    font-weight: 800;
                  }
                  .slc-mod-sec-head h3 {
                    margin: 0;
                    color: #17324d;
                    font: 700 10.5pt Georgia, "Times New Roman", serif;
                  }
                  .slc-mod-fields {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 2.5mm 7mm;
                  }
                  .slc-mod-field { min-width: 0; }
                  .slc-mod-field.wide { grid-column: 1 / -1; }
                  .slc-mod-field label {
                    display: block;
                    margin-bottom: 0.8mm;
                    color: #68788a;
                    font-size: 6.8pt;
                    font-weight: 700;
                    letter-spacing: .15px;
                    text-transform: uppercase;
                  }
                  .slc-mod-entry {
                    min-height: 6.5mm;
                    padding: 1.2mm 2mm;
                    border: 1px solid #dce3e9;
                    border-radius: 2px;
                    background: #fff;
                    color: #25394c;
                    font-size: 8.2pt;
                  }
                  .slc-mod-entry.remarks { min-height: 10mm; }
                  .slc-mod-footer {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    gap: 10mm;
                    margin-top: 4mm;
                    padding-top: 3.5mm;
                    border-top: 1px solid #d9e0e6;
                  }
                  .slc-mod-footer-label { margin-bottom: 1.5mm; color: #244967; }
                  .slc-mod-issue p {
                    display: flex;
                    gap: 4mm;
                    margin: 0.8mm 0;
                    font-size: 7.5pt;
                  }
                  .slc-mod-issue p span { width: 22mm; color: #718092; }
                  .slc-mod-issue p strong { color: #263849; }
                  .slc-mod-issue small { display: block; margin-top: 1.5mm; color: #8995a2; font-size: 6.2pt; }
                  .slc-mod-bottom-note {
                    display: flex;
                    justify-content: space-between;
                    margin-top: 4mm;
                    padding-top: 2mm;
                    border-top: 1px solid #edf0f3;
                    color: #9aa5af;
                    font-size: 5.5pt;
                    font-weight: 700;
                    letter-spacing: 1px;
                  }
                  @media print {
                    @page { size: A4 portrait; margin: 5mm; }
                    .slc-mod-sheet {
                      width: 100% !important;
                      max-width: 198mm !important;
                      min-height: 0 !important;
                      height: auto !important;
                      padding: 5mm 9mm 4mm !important;
                      margin: 0 auto !important;
                      box-shadow: none !important;
                      break-inside: avoid;
                      page-break-inside: avoid;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                    }
                    .slc-mod-masthead { padding: 0 0 2.5mm !important; grid-template-columns: 20mm 1fr 18mm !important; gap: 3mm !important; }
                    .slc-mod-crest { width: 18mm !important; height: 19mm !important; }
                    .slc-mod-crest img { width: 16mm !important; height: 17mm !important; }
                    .slc-mod-heading h1 { font-size: 14.5pt !important; margin: 1mm 0 0.5mm !important; }
                    .slc-mod-mark { width: 17mm !important; height: 17mm !important; font-size: 11pt !important; }
                    .slc-mod-title-band { margin: 2.5mm 0 2.5mm !important; padding: 2.5mm 4mm !important; }
                    .slc-mod-title-band h2 { font-size: 15pt !important; margin: 0.5mm 0 !important; }
                    .slc-mod-meta { margin-bottom: 2.5mm !important; gap: 3mm !important; }
                    .slc-mod-meta div { padding: 1.5mm 2.5mm !important; }
                    .slc-mod-section { margin-bottom: 2.2mm !important; }
                    .slc-mod-sec-head { margin-bottom: 1.5mm !important; padding-bottom: 1mm !important; }
                    .slc-mod-sec-num { width: 5.5mm !important; height: 5.5mm !important; font-size: 6.5pt !important; }
                    .slc-mod-sec-head h3 { font-size: 9.5pt !important; }
                    .slc-mod-fields { gap: 1.4mm 5mm !important; }
                    .slc-mod-field label { font-size: 6.2pt !important; margin-bottom: 0.4mm !important; }
                    .slc-mod-entry { min-height: 5mm !important; padding: 0.7mm 1.8mm !important; font-size: 7.8pt !important; }
                    .slc-mod-entry.remarks { min-height: 6.5mm !important; }
                    .slc-mod-footer { margin-top: 2.5mm !important; padding-top: 2mm !important; }
                    .slc-mod-bottom-note { margin-top: 2mm !important; padding-top: 1.5mm !important; }
                  }
                `}</style>
                <div className="slc-mod-sheet">
                  {showHeader && (
                    <>
                      <div className="slc-mod-top-accent" />
                      <header className="slc-mod-masthead">
                        <div className="slc-mod-crest">
                          <img
                            src="/api/asset/mono.jpg"
                            alt="School crest"
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                          />
                        </div>
                        <div className="slc-mod-heading">
                          <div className="slc-mod-eyebrow">OFFICIAL SCHOOL DOCUMENT</div>
                          <h1>{branding?.school_name || 'Native School for Girls High School'}</h1>
                          <p>
                            {branding?.address || '34-I, A-2 Township, Lahore.'}
                            <span>&bull;</span>
                            Phone: {branding?.phone || '04236303206'}
                          </p>
                        </div>
                        <div className="slc-mod-mark">
                          {schoolInitials(branding?.school_name)}
                          <small>EST. SCHOOL</small>
                        </div>
                      </header>
                    </>
                  )}

                  <section className="slc-mod-title-band">
                    <div className="slc-mod-kicker">STUDENT RECORDS DEPARTMENT</div>
                    <h2>School Leaving Certificate</h2>
                    <p>This is to certify the particulars recorded below.</p>
                  </section>

                  <section className="slc-mod-meta">
                    <div><span>Serial number</span><strong>{titleMode === 'print_empty' ? '________' : (serialNo || '________')}</strong></div>
                    <div><span>Registration number</span><strong>{titleMode === 'print_empty' ? '________________' : (regNo || '________________')}</strong></div>
                    <div><span>Admission number</span><strong>{s.admission_no || '________'}</strong></div>
                  </section>

                  <section className="slc-mod-section">
                    <div className="slc-mod-sec-head"><span className="slc-mod-sec-num">01</span><h3>Student information</h3></div>
                    <div className="slc-mod-fields">
                      <div className="slc-mod-field"><label>Student's full name</label><div className="slc-mod-entry">{s.name || ''}</div></div>
                      <div className="slc-mod-field"><label>Father's name</label><div className="slc-mod-entry">{s.father_name || ''}</div></div>
                      <div className="slc-mod-field"><label>Date of birth</label><div className="slc-mod-entry">{formatLongDate(s.dob)}</div></div>
                      <div className="slc-mod-field"><label>Place of birth</label><div className="slc-mod-entry">{s.place_of_birth || ''}</div></div>
                      <div className="slc-mod-field"><label>Religion</label><div className="slc-mod-entry">{s.religion || ''}</div></div>
                      <div className="slc-mod-field"><label>Caste</label><div className="slc-mod-entry">{s.caste || ''}</div></div>
                      <div className="slc-mod-field wide"><label>Home address</label><div className="slc-mod-entry">{s.address || ''}</div></div>
                    </div>
                  </section>

                  <section className="slc-mod-section">
                    <div className="slc-mod-sec-head"><span className="slc-mod-sec-num">02</span><h3>Admission &amp; attendance</h3></div>
                    <div className="slc-mod-fields">
                      <div className="slc-mod-field"><label>Class at admission</label><div className="slc-mod-entry">{s.adm_class || ''}</div></div>
                      <div className="slc-mod-field"><label>Admission date</label><div className="slc-mod-entry">{formatLongDate(s.adm_date)}</div></div>
                      <div className="slc-mod-field"><label>Present class</label><div className="slc-mod-entry">{[s.class_name, s.section].filter(Boolean).join(' ')}</div></div>
                      <div className="slc-mod-field"><label>Date of leaving</label><div className="slc-mod-entry">{titleMode === 'print_empty' ? '' : formatLongDate(leavingDate)}</div></div>
                      <div className="slc-mod-field"><label>Attendance during the year</label><div className="slc-mod-entry">{titleMode === 'print_empty' ? 'Total ____ out of ____' : `Total ${attTotal} out of ${attOutOf}`}</div></div>
                      <div className="slc-mod-field"><label>Father's occupation</label><div className="slc-mod-entry">{s.occupation || ''}</div></div>
                    </div>
                  </section>

                  <section className="slc-mod-section">
                    <div className="slc-mod-sec-head"><span className="slc-mod-sec-num">03</span><h3>Conduct &amp; academic record</h3></div>
                    <div className="slc-mod-fields">
                      <div className="slc-mod-field"><label>Character</label><div className="slc-mod-entry">{titleMode === 'print_empty' ? '' : character}</div></div>
                      <div className="slc-mod-field"><label>Reason for leaving</label><div className="slc-mod-entry">{titleMode === 'print_empty' ? '' : reason}</div></div>
                      <div className="slc-mod-field wide"><label>Extra-curricular activities</label><div className="slc-mod-entry">{titleMode === 'print_empty' ? '' : extraCurr}</div></div>
                      <div className="slc-mod-field wide">
                        <label>Examination / class</label>
                        <div className="slc-mod-entry">
                          {titleMode === 'print_empty'
                            ? '____________________________   Roll No. __________________'
                            : `${appearedIn || '____________________________'}   Roll No. ${rollNo || '__________________'}`}
                        </div>
                      </div>
                      <div className="slc-mod-field wide">
                        <label>Marks obtained / total marks / grade</label>
                        <div className="slc-mod-entry">
                          {titleMode === 'print_empty'
                            ? '____________ / ____________   Grade ____________'
                            : `${obtMarks || '____________'} / ${totMarks || '____________'}   Grade ${grade || '____________'}`}
                        </div>
                      </div>
                      <div className="slc-mod-field wide"><label>Remarks</label><div className="slc-mod-entry remarks">{titleMode === 'print_empty' ? '' : remarks}</div></div>
                    </div>
                  </section>

                  <footer className="slc-mod-footer">
                    <div className="slc-mod-issue">
                      <div className="slc-mod-footer-label">CERTIFICATE ISSUANCE</div>
                      <p><span>Issue date</span><strong>{formatLongDate(new Date().toISOString())}</strong></p>
                      <p><span>Prepared by</span><strong>{preparedBy || branding?.admin_name || '________________________'}</strong></p>
                      <small>Printed: {new Date().toLocaleString()}</small>
                    </div>
                    <OfficialSignature role="principal" showStamp compact />
                  </footer>
                  <div className="slc-mod-bottom-note">
                    <span>{(branding?.school_name || 'NATIVE SCHOOL FOR GIRLS HIGH SCHOOL').toUpperCase()}</span>
                    <span>{(branding?.address || 'LAHORE · PAKISTAN').toUpperCase()}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
            <style>{`
              @page { size: A4; margin: 12mm; }
              .slc-a4-cert {
                width: 186mm;
                min-height: 273mm;
                margin: auto;
                padding: 13mm 12mm 11mm;
                background: #fff;
                color: #263548;
                font-family: "Segoe UI", Arial, sans-serif;
                border: ${showHeader ? '1.5px solid #183b5b' : 'none'};
                outline: ${showHeader ? '1px solid #c5a56a' : 'none'};
                outline-offset: -6px;
                box-shadow: 0 12px 34px rgba(24, 44, 64, 0.12);
                box-sizing: border-box;
              }
              .slc-a4-header {
                display: grid;
                grid-template-columns: 25mm 1fr 25mm;
                gap: 5mm;
                align-items: center;
                min-height: 27mm;
              }
              .slc-a4-logo {
                width: 22mm;
                height: 25mm;
                object-fit: contain;
              }
              .slc-a4-school {
                text-align: center;
              }
              .slc-a4-school h1 {
                margin: 0 0 3px;
                color: #173b5b;
                font: 700 17pt Georgia, "Times New Roman", serif;
              }
              .slc-a4-school p {
                margin: 2px 0;
                color: #566579;
                font-size: 8.5pt;
              }
              .slc-a4-rule {
                height: 2px;
                margin: 5mm 0;
                background: linear-gradient(90deg, #c5a56a, #173b5b 48%, #c5a56a);
              }
              .slc-a4-title {
                margin: 0 0 8mm;
                text-align: center;
                color: #173b5b;
                font: italic 700 15pt Georgia, "Times New Roman", serif;
              }
              .slc-a4-details {
                display: grid;
                grid-template-columns: 1fr 1fr;
                column-gap: 10mm;
                row-gap: 5mm;
              }
              .slc-a4-field {
                min-width: 0;
                min-height: 7mm;
                display: flex;
                align-items: baseline;
                gap: 2mm;
                border-bottom: 1px solid #aab5c2;
                padding: 0 0 1.2mm;
                font-size: 8.8pt;
              }
              .slc-a4-field b {
                flex: 0 0 auto;
                color: #24364b;
                font-size: 8.2pt;
              }
              .slc-a4-field span {
                flex: 1;
                min-width: 10mm;
                color: #344054;
              }
              .slc-a4-field.full {
                grid-column: 1 / -1;
              }
              .slc-a4-remarks {
                min-height: 10mm;
                margin-top: 1mm;
              }
              .slc-a4-footer {
                display: flex;
                justify-content: space-between;
                align-items: flex-end;
                gap: 12mm;
                margin-top: 17mm;
              }
              .slc-a4-issue p {
                margin: 0 0 4px;
                font-size: 8pt;
                color: #263548;
              }
              .slc-a4-issue small {
                color: #7b8794;
                font-size: 6.5pt;
              }
              @media print {
                @page {
                  size: A4 portrait;
                  margin: 8mm;
                }
                .slc-a4-cert {
                  width: 100% !important;
                  max-width: 190mm !important;
                  min-height: 252mm !important;
                  margin: 0 auto !important;
                  padding: 10mm 11mm 9mm !important;
                  box-shadow: none !important;
                  break-inside: avoid;
                  page-break-inside: avoid;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }
                .slc-a4-footer {
                  margin-top: 11mm !important;
                }
              }
            `}</style>
            <div className="slc-a4-cert">
              {showHeader && (
                <>
                  <header className="slc-a4-header">
                    <img
                      className="slc-a4-logo"
                      src="/api/asset/mono.jpg"
                      alt="School emblem"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                    <div className="slc-a4-school">
                      <h1>{branding?.school_name || 'Native School for Girls High School'}</h1>
                      <p>{branding?.address || '34-I, A-2 Township, Lahore.'}</p>
                      <p>Phone: {branding?.phone || '04236303206'}</p>
                    </div>
                    <div />
                  </header>
                  <div className="slc-a4-rule" />
                </>
              )}
              <h2 className="slc-a4-title">School Leaving Certificate</h2>
              <section className="slc-a4-details">
                <div className="slc-a4-field"><b>Sr. No.</b><span>{titleMode === 'print_empty' ? '' : serialNo}</span></div>
                <div className="slc-a4-field"><b>Reg. No.</b><span>{titleMode === 'print_empty' ? '' : regNo}</span></div>
                <div className="slc-a4-field"><b>Student's Name</b><span>{s.name || ''}</span></div>
                <div className="slc-a4-field"><b>Father's Name</b><span>{s.father_name || ''}</span></div>
                <div className="slc-a4-field"><b>Date of Birth</b><span>{s.dob || ''}</span></div>
                <div className="slc-a4-field"><b>Place of Birth</b><span>{s.place_of_birth || ''}</span></div>
                <div className="slc-a4-field"><b>Admission No.</b><span>{s.admission_no || ''}</span></div>
                <div className="slc-a4-field"><b>Admission Date</b><span>{s.adm_date || ''}</span></div>
                <div className="slc-a4-field"><b>Class in which student was admitted</b><span>{s.adm_class || ''}</span></div>
                <div className="slc-a4-field"><b>Cast</b><span>{s.caste || ''}</span></div>
                <div className="slc-a4-field"><b>Present Class</b><span>{[s.class_name, s.section].filter(Boolean).join(' ')}</span></div>
                <div className="slc-a4-field"><b>Date of Leaving</b><span>{titleMode === 'print_empty' ? '' : leavingDate}</span></div>
                <div className="slc-a4-field"><b>Attendance During the year</b><span>{titleMode === 'print_empty' ? '' : `Total ${attTotal} out of ${attOutOf}`}</span></div>
                <div className="slc-a4-field"><b>Father's occupation</b><span>{s.occupation || ''}</span></div>
                <div className="slc-a4-field"><b>Character</b><span>{titleMode === 'print_empty' ? '' : character}</span></div>
                <div className="slc-a4-field full"><b>Reason of Leaving</b><span>{titleMode === 'print_empty' ? '' : reason}</span></div>
                <div className="slc-a4-field"><b>Religion</b><span>{s.religion || ''}</span></div>
                <div className="slc-a4-field"><b>Extra Curricular Activities</b><span>{titleMode === 'print_empty' ? '' : extraCurr}</span></div>
                <div className="slc-a4-field full"><b>Home Address</b><span>{s.address || ''}</span></div>
                <div className="slc-a4-field full">
                  <b>He/She appeared in</b>
                  <span>{titleMode === 'print_empty' ? '________ under Roll No. ________' : `${appearedIn || '________'} under Roll No. ${rollNo || '________'}`}</span>
                </div>
                <div className="slc-a4-field full">
                  <b>marks obtained</b>
                  <span>{titleMode === 'print_empty' ? '_____ total marks _____ and Grade _____' : `${obtMarks || '_____'} total marks ${totMarks || '_____'} and Grade ${grade || '_____'}`}</span>
                </div>
                <div className="slc-a4-field full slc-a4-remarks"><b>Remarks</b><span>{titleMode === 'print_empty' ? '' : remarks}</span></div>
              </section>
              <footer className="slc-a4-footer">
                <div className="slc-a4-issue">
                  <p><b>Issue date:</b> {new Date().toLocaleDateString()}</p>
                  <p><b>Prepared by:</b> {preparedBy || branding?.admin_name || ''}</p>
                  <small>Print Date &amp; Time: {new Date().toLocaleString()}</small>
                </div>
                <OfficialSignature role="principal" showStamp />
              </footer>
            </div>
              </>
            )}
          </div>
        ) : (
          <div className={`bg-white max-w-[780px] mx-auto p-8 text-black text-xs ${showHeader ? 'border-4 border-double border-black' : ''}`}>
            {showHeader && (
              <div className="flex items-start gap-4 mb-4">
                <img src="/api/asset/mono.jpg" alt="Logo" className="w-16 h-16 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                <div className="flex-1 text-center">
                  <div className="text-lg font-bold">{branding?.school_name || 'Native School for Girls High School'}</div>
                  <div className="text-xs">{branding?.address || '34-I, A-2 Township, Lahore.'}</div>
                  <div className="text-[11px]">Phone: {branding?.phone || '04236303206'}</div>
                </div>
              </div>
            )}

            {mode === 'char1' && (
              <div className="space-y-6 py-4">
                <div className="text-center text-base font-bold italic underline">CHARACTER CERTIFICATE</div>
                <div className="text-sm leading-8 italic font-semibold">
                  <p>Certified that Mr./Miss. <span className="border-b border-black px-4">{s.name}</span> S/D/O <span className="border-b border-black px-4">{s.father_name}</span></p>
                  <p>bearing Admission No. <span className="border-b border-black px-6">{s.admission_no}</span> was a regular student of this institution.</p>
                  <p className="mt-3">During studies in this school his/her conduct &amp; moral character has been good.</p>
                  <p className="mt-3">Wish him/her success in all walks of life.</p>
                </div>
                <div className="pt-12 flex justify-between items-end font-bold text-xs px-6">
                  <span>CHIEF PROCTOR</span>
                  <OfficialSignature role="principal" label="PRINCIPAL" showStamp />
                </div>
              </div>
            )}

            {mode === 'char2' && (
              <div className="space-y-4 py-2">
                <div className="text-center text-base font-bold italic underline">CHARACTER CERTIFICATE</div>
                <div className="flex justify-between font-bold">
                  <span>Reg. No.: {regNo}</span>
                  <span>Sr. No. {serialNo}</span>
                </div>
                <div className="text-xs leading-7 font-medium">
                  <p>This is to certify that <span className="border-b border-dotted border-black px-4 font-bold">{s.name}</span></p>
                  <p>Son/Daughter of <span className="border-b border-dotted border-black px-4 font-bold">{s.father_name}</span> and Admission No. <span className="border-b border-dotted border-black px-4 font-bold">{s.admission_no}</span></p>
                  <p>was a bonafide student of our institution from <span className="border-b border-dotted border-black px-3">{s.adm_date}</span> to <span className="border-b border-dotted border-black px-3">{leavingDate}</span>.</p>
                  <p>His/Her date of birth according to the records maintained in the institution is <span className="border-b border-dotted border-black px-4">{s.dob}</span>.</p>
                  <p>He/She is present studying in Class <span className="border-b border-dotted border-black px-4 font-bold">{s.class_name} {s.section}</span>.</p>
                  <p>He/She appeared from this institution for examination of Board <span className="border-b border-dotted border-black px-4">{appearedIn}</span> under Roll Number <span className="border-b border-dotted border-black px-4">{rollNo}</span> and obtained <strong>{obtMarks}/{totMarks}</strong> marks and percentage is <strong>{pct}%</strong> thus securing a <strong>{grade}</strong> Grade.</p>
                  <p className="mt-2">We further testify that to our knowledge this student bears a good moral character, and that his/her conduct during the years that he/she has been in the school was Excellent.</p>
                </div>
                <div className="pt-8 flex justify-between items-end font-bold text-xs">
                  <span>Class Incharge: _______________</span>
                  <OfficialSignature role="principal" showStamp />
                </div>
              </div>
            )}

            {mode === 'birth' && (
              <div className="space-y-4 py-2">
                <div className="text-center text-base font-bold italic underline">Birth Certificate</div>
                <div className="flex justify-between font-bold">
                  <span className="border border-black px-4 py-1">Ref: {serialNo}</span>
                  <span className="border border-black px-4 py-1">Date: {new Date().toLocaleDateString()}</span>
                </div>
                <div className="text-center font-bold underline">TO WHOM IT MAY CONCERN</div>
                <div className="text-xs leading-7 font-medium">
                  <p>It is certified that Mr./Miss: <span className="border-b border-black px-4 font-bold">{s.name}</span></p>
                  <p>Son / Daughter of <span className="border-b border-black px-4 font-bold">{s.father_name}</span></p>
                  <p>is the regular student of this Institution.</p>
                  <p>He/She has been studying in class <span className="border-b border-black px-4 font-bold">{s.class_name} {s.section}</span></p>
                  <p>Under Admission No. <span className="border-b border-black px-4 font-bold">{s.admission_no}</span></p>
                  <p>His/Her date of birth as per our Institution record is <span className="border-b border-black px-4 font-bold">{s.dob || '________________'}</span></p>
                  <p className="mt-2">For further details please do not hesitate to contact:</p>
                  <p><strong>Phone :</strong> {s.mobile || s.home_tel || '04236303206'}</p>
                </div>
                <div className="pt-8 flex justify-between items-end font-bold text-xs">
                  <OfficialSignature role="principal" label="Office Stamp" showStamp />
                  <span className="text-[10px] font-normal">Issued Date &amp; time: {new Date().toLocaleString()}</span>
                  <OfficialSignature role="accountant" label={branding?.admin_name || 'Admin'} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Certificates &amp; Letter Head</h1>
        <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
          {[
            { id: 'slc', label: 'School Leaving Certificate' },
            { id: 'char1', label: 'Character Cert Type 1' },
            { id: 'char2', label: 'Character Cert Type 2' },
            { id: 'birth', label: 'Birth Certificate' },
            { id: 'letter', label: 'Letter Head' },
          ].map((t) => (
            <button key={t.id} onClick={() => setMode(t.id as CertMode)} className={`px-3 py-1.5 rounded-xl border ${mode === t.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'letter' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white rounded-2xl border p-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="font-bold block mb-1">Ref No.</label><input value={letterRef} onChange={(e) => setLetterRef(e.target.value)} className="w-full px-3 py-1.5 border rounded-xl" /></div>
              <div><label className="font-bold block mb-1">Date</label><input value={letterDate} onChange={(e) => setLetterDate(e.target.value)} className="w-full px-3 py-1.5 border rounded-xl" /></div>
            </div>
            <textarea rows={10} value={letterBody} onChange={(e) => setLetterBody(e.target.value)} className="w-full p-3 border rounded-xl text-sm" />
            <div className="flex gap-2">
              <button onClick={() => { setLetters((p) => [{ id: Date.now(), refNo: letterRef, date: letterDate, body: letterBody }, ...p]); }} className="px-4 py-2 bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1"><Plus className="w-4 h-4" /> Save letter</button>
              <button onClick={() => setPreviewOpen(true)} className="px-4 py-2 bg-blue-600 text-white rounded-xl font-bold flex items-center gap-1"><Printer className="w-4 h-4" /> Print Letter</button>
            </div>
          </div>
          <div className="bg-white rounded-2xl border p-4 space-y-2 text-xs">
            <div className="font-bold text-slate-700 border-b pb-2 flex items-center gap-1.5"><FileText className="w-4 h-4 text-blue-600" /> Saved Letters</div>
            {letters.map((l) => (
              <div key={l.id} onClick={() => { setLetterRef(l.refNo); setLetterDate(l.date); setLetterBody(l.body); }} className="p-2.5 border rounded-xl cursor-pointer hover:bg-blue-50 flex justify-between items-center">
                <div><div className="font-bold">{l.refNo}</div><div className="text-[11px] text-slate-500">{l.date}</div></div>
                <button onClick={(e) => { e.stopPropagation(); setLetters((p) => p.filter((x) => x.id !== l.id)); }} className="text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border p-5 space-y-4 text-xs">
          <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2 border-b pb-3">
            <select value={searchField} onChange={(e) => setSearchField(e.target.value)} className="px-2.5 py-1.5 border rounded-xl bg-white font-semibold">
              <option value="Admission No.">Admission No.</option>
              <option value="Student's Name">Student's Name</option>
            </select>
            <input value={searchVal} onChange={(e) => setSearchVal(e.target.value)} placeholder={`Enter ${searchField}...`} className="px-3 py-1.5 border rounded-xl w-44" />
            <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white rounded-xl font-semibold flex items-center gap-1"><Search className="w-3.5 h-3.5" /> Search Record</button>

            <div className="ml-auto flex flex-wrap items-center gap-3">
              {mode === 'slc' && (
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSlcTemplate('classic')}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${slcTemplate === 'classic' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
                  >
                    Design 1 (Classic)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlcTemplate('modern')}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${slcTemplate === 'modern' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
                  >
                    Design 2 (Modern)
                  </button>
                </div>
              )}
              <label className="flex items-center gap-1 cursor-pointer font-semibold"><input type="radio" checked={titleMode === 'print_title'} onChange={() => setTitleMode('print_title')} /> Print Title</label>
              <label className="flex items-center gap-1 cursor-pointer font-semibold"><input type="radio" checked={titleMode === 'not_print_title'} onChange={() => setTitleMode('not_print_title')} /> Not Print Title</label>
              <label className="flex items-center gap-1 cursor-pointer font-semibold"><input type="radio" checked={titleMode === 'print_empty'} onChange={() => setTitleMode('print_empty')} /> Print empty</label>
              <button type="button" onClick={() => setPreviewOpen(true)} className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1.5"><Printer className="w-4 h-4" /> Print Preview</button>
            </div>
          </form>

          {student && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><label className="block font-semibold mb-1">Serial No.</label><input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Reg. No.</label><input value={regNo} onChange={(e) => setRegNo(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Student Name</label><input readOnly value={student.name} className="w-full px-2.5 py-1.5 border rounded-lg bg-slate-50 font-bold" /></div>
              <div><label className="block font-semibold mb-1">Father's Name</label><input readOnly value={student.father_name} className="w-full px-2.5 py-1.5 border rounded-lg bg-slate-50" /></div>
              <div><label className="block font-semibold mb-1">Date of Leaving</label><input type="date" value={leavingDate} onChange={(e) => setLeavingDate(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Character</label><input value={character} onChange={(e) => setCharacter(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Reason of Leaving</label><input value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Dues Paid Upto</label><input value={duesPaidUpto} onChange={(e) => setDuesPaidUpto(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Board / Exam</label><input value={appearedIn} onChange={(e) => setAppearedIn(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Board Roll No.</label><input value={rollNo} onChange={(e) => setRollNo(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div><label className="block font-semibold mb-1">Obtained / Total Marks</label><div className="flex gap-1"><input type="number" value={obtMarks} onChange={(e) => setObtMarks(e.target.value)} className="w-1/2 px-2 py-1.5 border rounded-lg" /><input type="number" value={totMarks} onChange={(e) => setTotMarks(e.target.value)} className="w-1/2 px-2 py-1.5 border rounded-lg" /></div></div>
              <div><label className="block font-semibold mb-1">Grade / Prepared By</label><div className="flex gap-1"><input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="Grade" className="w-1/3 px-2 py-1.5 border rounded-lg" /><input value={preparedBy} onChange={(e) => setPreparedBy(e.target.value)} placeholder="Prepared by" className="w-2/3 px-2 py-1.5 border rounded-lg" /></div></div>
              <div><label className="block font-semibold mb-1">Attendance (Total / Out of)</label><div className="flex gap-1"><input type="number" value={attTotal} onChange={(e) => setAttTotal(e.target.value)} className="w-1/2 px-2 py-1.5 border rounded-lg" /><input type="number" value={attOutOf} onChange={(e) => setAttOutOf(e.target.value)} className="w-1/2 px-2 py-1.5 border rounded-lg" /></div></div>
              <div><label className="block font-semibold mb-1">Extra-Curricular Activities</label><input value={extraCurr} onChange={(e) => setExtraCurr(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Remarks</label><input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full px-2.5 py-1.5 border rounded-lg" /></div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
