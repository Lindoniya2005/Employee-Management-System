/* Sample data and constants shared by store.js and app.js */

const DEPARTMENTS = ['Engineering', 'Design', 'Marketing', 'Sales', 'HR', 'Finance', 'Operations'];
const STATUSES = ['Active', 'On Leave', 'Inactive'];

// Document upload settings
const DOC_CATEGORIES = ['Resume', 'ID Proof', 'Offer Letter', 'Contract', 'Certificate', 'Payslip', 'Other'];
const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB per file

// Annual salaries in Indian Rupees

const SAMPLE_EMPLOYEES = [
  { id: 'EMP-1001', firstName: 'Arun', lastName: 'Kumar', email: 'arun.kumar@staffdesk.io', phone: '+91 98765 43210', department: 'Engineering', role: 'Senior Frontend Developer', status: 'Active', salary: 1850000, joinDate: '2021-03-15', location: 'Chennai' },
  { id: 'EMP-1002', firstName: 'Priya', lastName: 'Devi', email: 'priya.devi@staffdesk.io', phone: '+91 91234 56780', department: 'Design', role: 'Product Designer', status: 'Active', salary: 1400000, joinDate: '2022-07-01', location: 'Coimbatore' },
  { id: 'EMP-1003', firstName: 'Karthik', lastName: 'Rajan', email: 'karthik.rajan@staffdesk.io', phone: '+91 99887 76655', department: 'Sales', role: 'Account Executive', status: 'Active', salary: 950000, joinDate: '2023-01-09', location: 'Madurai' },
  { id: 'EMP-1004', firstName: 'Kavitha', lastName: 'Lakshmi', email: 'kavitha.lakshmi@staffdesk.io', phone: '+91 90000 11223', department: 'HR', role: 'HR Business Partner', status: 'On Leave', salary: 1100000, joinDate: '2020-11-23', location: 'Salem' },
  { id: 'EMP-1005', firstName: 'Vijay', lastName: 'Anand', email: 'vijay.anand@staffdesk.io', phone: '+91 98111 22334', department: 'Engineering', role: 'Backend Developer', status: 'Active', salary: 1600000, joinDate: '2022-02-14', location: 'Trichy' },
  { id: 'EMP-1006', firstName: 'Divya', lastName: 'Shree', email: 'divya.shree@staffdesk.io', phone: '+91 97654 32109', department: 'Marketing', role: 'Content Strategist', status: 'Active', salary: 900000, joinDate: '2024-04-02', location: 'Erode' },
  { id: 'EMP-1007', firstName: 'Suresh', lastName: 'Babu', email: 'suresh.babu@staffdesk.io', phone: '+91 93456 78901', department: 'Finance', role: 'Financial Analyst', status: 'Active', salary: 1250000, joinDate: '2021-09-20', location: 'Tirunelveli' },
  { id: 'EMP-1008', firstName: 'Meena', lastName: 'Kumari', email: 'meena.kumari@staffdesk.io', phone: '+91 94567 89012', department: 'Operations', role: 'Operations Manager', status: 'Active', salary: 1700000, joinDate: '2019-06-10', location: 'Thanjavur' },
  { id: 'EMP-1009', firstName: 'Pradeep', lastName: 'Kumar', email: 'pradeep.kumar@staffdesk.io', phone: '+91 95678 90123', department: 'Engineering', role: 'DevOps Engineer', status: 'Active', salary: 1750000, joinDate: '2023-05-22', location: 'Coimbatore' },
  { id: 'EMP-1010', firstName: 'Nandhini', lastName: 'Ravi', email: 'nandhini.ravi@staffdesk.io', phone: '+91 96789 01234', department: 'Design', role: 'UI Designer', status: 'Inactive', salary: 850000, joinDate: '2022-10-03', location: 'Tiruppur' },
  { id: 'EMP-1011', firstName: 'Saravanan', lastName: 'Murugan', email: 'saravanan.murugan@staffdesk.io', phone: '+91 97890 12345', department: 'Sales', role: 'Sales Manager', status: 'Active', salary: 1500000, joinDate: '2020-01-27', location: 'Chennai' },
  { id: 'EMP-1012', firstName: 'Revathi', lastName: 'Balan', email: 'revathi.balan@staffdesk.io', phone: '+91 98901 23456', department: 'Marketing', role: 'Marketing Manager', status: 'Active', salary: 1650000, joinDate: '2021-12-06', location: 'Madurai' },
  { id: 'EMP-1013', firstName: 'Mohan', lastName: 'Raj', email: 'mohan.raj@staffdesk.io', phone: '+91 99012 34567', department: 'Engineering', role: 'QA Engineer', status: 'On Leave', salary: 1050000, joinDate: '2023-08-14', location: 'Chennai' },
  { id: 'EMP-1014', firstName: 'Janani', lastName: 'Priya', email: 'janani.priya@staffdesk.io', phone: '+91 90123 45678', department: 'Finance', role: 'Accountant', status: 'Active', salary: 800000, joinDate: '2024-11-18', location: 'Vellore' },
  { id: 'EMP-1015', firstName: 'Dinesh', lastName: 'Kumar', email: 'dinesh.kumar@staffdesk.io', phone: '+91 91234 50987', department: 'Operations', role: 'Logistics Coordinator', status: 'Active', salary: 700000, joinDate: '2025-02-10', location: 'Karur' },
  { id: 'EMP-1016', firstName: 'Keerthana', lastName: 'Devi', email: 'keerthana.devi@staffdesk.io', phone: '+91 92345 61098', department: 'HR', role: 'Talent Acquisition Lead', status: 'Active', salary: 1200000, joinDate: '2022-05-30', location: 'Tiruchirappalli' },
  { id: 'EMP-1017', firstName: 'Manikandan', lastName: 'S', email: 'manikandan.s@staffdesk.io', phone: '+91 93456 72109', department: 'Engineering', role: 'Mobile Developer', status: 'Active', salary: 1450000, joinDate: '2025-06-16', location: 'Erode' },
  { id: 'EMP-1018', firstName: 'Harini', lastName: 'Shankar', email: 'harini.shankar@staffdesk.io', phone: '+91 94567 83210', department: 'Design', role: 'UX Researcher', status: 'Active', salary: 1150000, joinDate: '2026-08-25', location: 'Namakkal' },
  { id: 'EMP-1019', firstName: 'Praveen', lastName: 'Raj', email: 'praveen.raj@staffdesk.io', phone: '+91 95678 94321', department: 'Sales', role: 'Sales Development Rep', status: 'Active', salary: 600000, joinDate: '2026-09-15', location: 'Karur' },
  { id: 'EMP-1020', firstName: 'Aishwarya', lastName: 'Devi', email: 'aishwarya.devi@staffdesk.io', phone: '+91 96789 05432', department: 'Marketing', role: 'SEO Specialist', status: 'Inactive', salary: 750000, joinDate: '2023-03-13', location: 'Dindigul' },
  { id: 'EMP-1021', firstName: 'Senthil', lastName: 'Kumar', email: 'senthil.kumar@staffdesk.io', phone: '+91 97890 16543', department: 'Engineering', role: 'Engineering Manager', status: 'Active', salary: 2600000, joinDate: '2018-08-01', location: 'Chennai' },
  { id: 'EMP-1022', firstName: 'Abinaya', lastName: 'M', email: 'abinaya.m@staffdesk.io', phone: '+91 98901 27654', department: 'Finance', role: 'Payroll Specialist', status: 'Active', salary: 780000, joinDate: '2026-10-06', location: 'Theni' },
  { id: 'EMP-1023', firstName: 'Gokul', lastName: 'Krishnan', email: 'gokul.krishnan@staffdesk.io', phone: '+91 99012 38765', department: 'Operations', role: 'Facilities Executive', status: 'On Leave', salary: 550000, joinDate: '2024-07-08', location: 'Pollachi' },
  { id: 'EMP-1024', firstName: 'Soundarya', lastName: 'Devi', email: 'soundarya.devi@staffdesk.io', phone: '+91 90123 49876', department: 'Engineering', role: 'Data Engineer', status: 'Active', salary: 1550000, joinDate: '2026-07-21', location: 'Tirunelveli' }
];
