// @vitest-environment node
// Staff-created appointments must say where the patient came from.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => {} }));
vi.mock('@/app/lib/adminAuth', () => ({
  requirePermission: async () => null,
  getAdminUser: async () => ({ _id: 'u1', name: 'Staff', email: 's@x', role: 'admin', assignedClinics: ['all'] }),
}));
const create = vi.fn(async (doc: any) => ({ _id: 'a1', ...doc }));
vi.mock('@/app/models/Appointment', () => ({ default: { findOne: () => ({ lean: async () => null }), create: (d: any) => create(d) } }));
vi.mock('@/app/models/DoctorSlotBlock', () => ({ default: { findOne: () => ({ lean: async () => null }) } }));
vi.mock('@/app/models/AppointmentAuditLog', () => ({ default: { create: async () => ({}) } }));
vi.mock('@/app/lib/appointmentQueue', () => ({ queueNotification: async () => {} }));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/admin/appointments/route';

const base = {
  patientName: 'Priya', patientPhone: '9876543210', branch: 'chennai',
  doctorId: 'd1', doctorName: 'Dr A', service: 'Hair', date: '2026-12-30', startTime: '10:00',
};
const post = (body: Record<string, unknown>) =>
  POST(new NextRequest('https://dryouthclinics.com/api/admin/appointments', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));

describe('POST /api/admin/appointments — source', () => {
  beforeEach(() => create.mockClear());

  it.each([undefined, '', '   '])('refuses a missing source (%j) and saves nothing', async (bookingSource) => {
    const res = await post({ ...base, bookingSource });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/Source/);
    expect(create).not.toHaveBeenCalled();
  });

  it('saves the source staff chose, trimmed', async () => {
    const res = await post({ ...base, bookingSource: ' Instagram ' });
    expect(res.status).toBe(201);
    expect(create.mock.calls[0][0].bookingSource).toBe('Instagram');
  });
});
