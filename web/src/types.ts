export type Role = 'admin' | 'broker' | 'asistan' | 'danisman';
export type PbxNumber = { did: string; type: 'personal' | 'listing' | 'hunt'; label: string; user_id: number | null; user_name?: string | null; trunk?: string | null; dial_prefix?: string | null };

// Uzmanlık bölgesi: danışman Pazar'da yalnızca bu bölgelerin ilanlarını görür (mahalle boşsa ilçenin tamamı)
// kind: mahalle / semt adı listeden seçildiyse türü (aynı adı taşıyan semt ve mahalle ayrı yerlerdir); elle yazılanlarda yoktur
export type Region = { city: string | null; district: string; neighborhood: string | null; kind?: 'semt' | 'mahalle' };

export type User = {
  id: number; name: string; title: string; role: Role; email: string; phone: string;
  forward_phone: string | null; extension: string | null; department: string | null;
  voice_announcement: number; call_via_mobile?: number; recording_broker: number; recording_assistant: number;
  work_start: string; work_end: string;
  saturday_enabled: number; saturday_start: string; saturday_end: string;
  sunday_enabled: number; sunday_start: string; sunday_end: string;
  numbers?: PbxNumber[];
  specialties?: string | null;
  regions?: Region[];
  status?: 'active' | 'pending';
};

export type OfficeSettings = { office_start: string; office_end: string; office_days: string };

export type Contact = {
  id: number; name: string; phone: string; type: 'ALICI' | 'SATICI'; created_at: string; note: string | null;
  owner_id: number | null; owner_name?: string | null;
};

export type CallStatus = 'initiated' | 'ringing' | 'answered' | 'completed' | 'missed' | 'failed';
export type Call = {
  id: number; direction: 'inbound' | 'outbound'; customer_phone: string;
  dialed_number: string | null; dialed_label: string | null; status: CallStatus;
  duration_sec: number; recording_ref: string | null; started_at: string;
  user_id?: number | null;
  contact_id: number | null; contact_name: string | null; contact_type: Contact['type'] | null; user_name: string | null;
  listing_ref?: string | null; listing_title?: string | null;
  outcome?: CallOutcome | null; outcome_note?: string | null;
};

export type CallOutcome = 'ilgileniyor' | 'randevu' | 'tekrar-ara' | 'ulasilamadi' | 'olumsuz';

export type ContactCard = Contact & {
  calls: Call[];
  sms: { id: number; message: string; status: 'sent' | 'failed'; created_at: string; user_name: string | null }[];
  appointments: { id: number; due_at: string; note: string | null; status: 'open' | 'done' | 'cancelled'; user_name: string | null }[];
};

export type Appointment = {
  id: number; user_id: number; contact_id: number | null; name: string; phone: string;
  due_at: string; remind_before: number; note: string | null; status: 'open' | 'done' | 'cancelled'; created_at: string;
};

export type Listing = {
  id: number; ref: string; title: string; category: 'konut' | 'ticari' | 'arazi'; district: string | null;
  price: number | null; url: string | null; user_id: number | null; user_name: string | null; active: number; created_at: string;
  deal?: 'satilik' | 'kiralik'; rooms?: string | null; area?: number | null; neighborhood?: string | null;
  published_at?: string | null; closed_at?: string | null; close_reason?: string | null;
};
