export interface CatalogDepartmentSeed {
  id: string;
  serviceElement: string;
  name: string;
}

export const SERVICE_ELEMENTS_AND_DEPARTMENTS: ReadonlyArray<{
  serviceElement: string;
  departments: ReadonlyArray<string>;
}> = [
  {
    serviceElement: 'Leadership and Management',
    departments: [
      'Finance',
      "MD's Office",
      "ED's Office",
      "PNO's Office",
      'Student Coordinators Office',
      'Research',
      'Internal Auditor',
      'Pastoral',
    ],
  },
  {
    serviceElement: 'Human Resource',
    departments: ['HR Office', 'St Kizito Day Care'],
  },
  {
    serviceElement: 'Administrative Support',
    departments: [
      "Hospital Admin's Office",
      'Procurement',
      'Central Store',
      'Transport',
      'Internal Security Office',
      'Records Office',
    ],
  },
  {
    serviceElement: 'Access to Care and Patients Rights',
    departments: ['Access to Care and Patients Rights'],
  },
  {
    serviceElement: 'Risk Management',
    departments: ['Risk Management'],
  },
  {
    serviceElement: 'Resuscitation',
    departments: ['Resuscitation'],
  },
  {
    serviceElement: 'Information Management, QA & QI',
    departments: ['ICT Office', 'Quality Assurance'],
  },
  {
    serviceElement: 'Infection Prevention and Control',
    departments: ['Infection Prevention and Control'],
  },
  {
    serviceElement: 'Inpatient Care',
    departments: [
      'Medical Care',
      'Surgical Care',
      'Paediatric Care',
      'Obstetrics and Maternity Care',
      'IPD Specialist Center',
      'ICU',
    ],
  },
  {
    serviceElement: 'Ambulatory Care',
    departments: [
      'Medical OPD',
      'Specialist Center OPD',
      'Public Health Dept',
      'Emergency Care',
      'Dialysis',
      'Eye Clinic',
      'Dental Clinic',
    ],
  },
  {
    serviceElement: 'Operating Theatre and Anaesthetic Care',
    departments: [
      'General Operating Theatre',
      'Transplant Theatre',
      'Specialist Center Theatre',
    ],
  },
  {
    serviceElement: 'Laboratory',
    departments: ['Laboratory'],
  },
  {
    serviceElement: 'Radiology and Diagnostic Imaging',
    departments: ['Radiology and Diagnostic Imaging'],
  },
  {
    serviceElement: 'Pharmacy',
    departments: [
      'Main Pharmacy',
      'Maternity Pharmacy',
      'IPD Pharmacy',
      'OPD Pharmacy',
      'PHD Pharmacy',
      'Specialist Center Pharmacy',
    ],
  },
  {
    serviceElement: 'Therapeutic Support',
    departments: ['Physiotherapy', 'Social Worker', 'Psychiatry', 'Others'],
  },
  {
    serviceElement: 'Central Sterile Supply Department',
    departments: ['CSSD'],
  },
  {
    serviceElement: 'Food Service',
    departments: ['Food Service'],
  },
  {
    serviceElement: 'Linen Management',
    departments: ['Linen Management'],
  },
  {
    serviceElement: 'House Keeping',
    departments: ['House Keeping'],
  },
  {
    serviceElement: 'Maintenance',
    departments: [
      'Plumbing',
      'Electrical',
      'Estates/Building',
      'Carpentry',
      'Waste Collection',
    ],
  },
  {
    serviceElement: 'Medical Equipment Management',
    departments: ['Medical Equipment Management'],
  },
];

export function buildSeedDepartments(): Array<{
  id: string;
  serviceElement: string;
  name: string;
  createdAt: string;
}> {
  const nowIso = '2026-01-01T00:00:00.000Z';
  const result: Array<{
    id: string;
    serviceElement: string;
    name: string;
    createdAt: string;
  }> = [];
  let idx = 1;
  for (const group of SERVICE_ELEMENTS_AND_DEPARTMENTS) {
    for (const name of group.departments) {
      result.push({
        id: `dep-${String(idx).padStart(3, '0')}`,
        serviceElement: group.serviceElement,
        name,
        createdAt: nowIso,
      });
      idx += 1;
    }
  }
  return result;
}
