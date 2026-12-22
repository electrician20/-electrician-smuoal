export type Role = 'admin' | 'office' | 'worker' | 'contractor';

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  must_change_password: boolean;
  totp_enabled?: boolean;
  mfa_method?: 'totp' | 'email';
  mfa_required?: boolean;
  last_login_at?: string | null;
  role: Role;
  role_label: string;
  created_at?: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
  projects_count?: number;
  anonymized_at?: string | null;
}

export type LeadStatus = 'new' | 'in_progress' | 'quote_sent' | 'approved' | 'rejected' | 'irrelevant';

export interface Lead {
  id: number;
  customer_id: number | null;
  customer_name?: string | null;
  name: string;
  phone: string | null;
  address: string | null;
  work_type: string | null;
  source: string;
  status: LeadStatus;
  notes: string | null;
  next_followup_at: string | null;
  assigned_to: number | null;
  assigned_name?: string | null;
  project_id: number | null;
  created_at: string;
}

export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';

export interface TeamMember {
  id: number;
  full_name: string;
  phone: string | null;
  role: Role;
  role_label: string;
}

export interface Project {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  customer_address?: string | null;
  name: string;
  address: string | null;
  work_type: string | null;
  contract_amount: number | null;
  start_date: string | null;
  end_date: string | null;
  status: ProjectStatus;
  progress: number;
  notes: string | null;
  paid_amount: number;
  created_at: string;
  updated_at: string;
  has_sent_quote?: boolean;
  has_approved_quote?: boolean;
  has_signed_contract?: boolean;
  last_report_date?: string | null;
  open_work_orders?: number;
  lead_id?: number | null;
  team?: TeamMember[];
}

export type QuoteStatus = 'draft' | 'sent' | 'approved' | 'rejected';

export interface QuoteItem {
  id?: number;
  description: string;
  quantity: number | string;
  unit_price: number | string;
  line_total?: number;
}

export interface Quote {
  id: number;
  project_id: number;
  quote_number: string;
  subtotal: number;
  vat: number;
  total: number;
  status: QuoteStatus;
  valid_until: string | null;
  notes: string | null;
  sent_at: string | null;
  created_at: string;
  items_count?: number;
  items?: QuoteItem[];
  vat_rate?: number;
  project_name?: string;
  project_address?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  customer_email?: string | null;
}

export interface Contract {
  id: number;
  project_id: number;
  quote_id: number | null;
  quote_number: string | null;
  title: string;
  amount: number | null;
  file_url: string | null;
  status: 'draft' | 'sent' | 'signed' | 'cancelled';
  signed_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface WorkOrder {
  id: number;
  title: string;
  description: string | null;
  assigned_to: number | null;
  assigned_name: string | null;
  scheduled_date: string | null;
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
  completed_at: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface ProgressReport {
  id: number;
  report_date: string;
  stage: string | null;
  progress_percent: number | null;
  description: string;
  issues: string | null;
  reported_by_name: string | null;
  reported_by_role: string | null;
  created_at: string;
}

export interface Payment {
  id: number;
  project_id: number;
  amount: number;
  payment_type: 'advance' | 'milestone' | 'final' | 'other';
  method: 'cash' | 'check' | 'transfer' | 'credit' | 'bit';
  paid_at: string;
  receipt_number: string | null;
  receipt_url: string | null;
  notes: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_by_name: string | null;
  project_name?: string;
  project_address?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
}

export interface PaymentsResponse {
  payments: Payment[];
  summary: { contract_amount: number | null; paid: number; balance: number | null };
}

export interface DocumentItem {
  id: number;
  doc_group: string;
  version_number: number;
  is_current: boolean;
  title: string;
  category: string;
  original_name: string | null;
  mime_type: string | null;
  size_bytes: number;
  sha256: string;
  voided_at: string | null;
  created_at: string;
  uploaded_by_name: string | null;
  versions_count?: number;
}

export interface AttentionItem {
  id: number;
  name: string;
  customer_name: string | null;
  progress: number;
  reasons: { type: 'overdue' | 'delay' | 'stage_overdue' | 'missing_report'; text: string }[];
}

export interface Dashboard {
  attention: AttentionItem[];
  stats: {
    active_projects: number;
    planning_projects: number;
    outstanding: number;
    open_leads?: number;
    new_leads?: number;
    followups_due?: number;
  };
  followups?: Pick<Lead, 'id' | 'name' | 'phone' | 'work_type' | 'status' | 'next_followup_at'>[];
  my_work_orders: { id: number; title: string; scheduled_date: string | null; status: string; project_id: number; project_name: string }[];
}

export interface Product {
  id: number;
  category: string;
  name: string;
  unit: string;
  unit_price: number | string | null;
  is_active: boolean;
  sort_order: number;
}
