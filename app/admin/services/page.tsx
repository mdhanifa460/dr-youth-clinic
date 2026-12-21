'use client';

import { looksLikePlasticSurgery } from '@/app/lib/serviceCategories';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Edit, Trash2, Loader, Search, Split } from 'lucide-react';
import Image from 'next/image';
import { getServiceCities, isCityPageIndexable } from '@/app/lib/serviceSeo';

interface Service {
  _id: string;
  name: string;
  location: string;
  targetLocations?: string[];
  locationSeo?: { location: string; localIntro?: string }[];
  copiedFrom?: string;
  category: string;
  price: number;
  currency: string;
  duration: number;
  status: 'draft' | 'active' | 'hidden';
  heroImage?: { url: string };
  createdAt: string;
}

const SERVICE_CATEGORIES = ['Skin', 'Hair', 'Laser', 'Plastic Surgery', 'Other'];

export default function ServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [splitProgress, setSplitProgress] = useState('');

  // The whole catalogue is small enough (well under a hundred documents)
  // to fetch once and filter entirely client-side — location/category/
  // status/search used to each trigger their own fresh server round trip
  // (plus a non-.lean() Mongoose hydration on the API side), so every tab
  // click cost a real network+DB delay even though nothing about the
  // dataset actually changed between clicks.
  useEffect(() => {
    fetchServices();
  }, []);

  const fetchServices = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/services');
      const data = await res.json();
      if (data.success) {
        setServices(data.data);
      }
    } catch (error) {
      console.error('Error fetching services:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (filter && !getServiceCities(s).includes(filter)) return false;
      if (category && s.category !== category) return false;
      if (status && s.status !== status) return false;
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, filter, category, status, search]);

  // Surgical treatments filed under another category — ticked by default, the
  // admin unticks any that should stay.
  const misfiled = services.filter((s) => s.category !== 'Plastic Surgery' && looksLikePlasticSurgery(s.name));
  const [keepOut, setKeepOut] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState(false);
  const toMove = misfiled.filter((s) => !keepOut.has(s._id));
  const moveToPlasticSurgery = async () => {
    setMoving(true);
    try {
      const res = await fetch('/api/admin/services/move-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: toMove.map((s) => s._id), category: 'Plastic Surgery' }),
      });
      const data = await res.json();
      if (!data.success) alert(data.message);
      await fetchServices();
    } catch {
      alert('Failed to move treatments');
    } finally {
      setMoving(false);
    }
  };

  const sharedServices = services.filter((s) => getServiceCities(s).length > 1);

  // One request per service, one at a time: a failure stops there and leaves
  // the remaining shared services untouched.
  const splitServices = async (list: Service[]) => {
    const what = list.length === 1 ? `"${list[0].name}"` : `${list.length} shared services`;
    if (!confirm(`Split ${what} into one service per branch?\n\nPage URLs stay the same. New branch copies stay out of Google until you add their local intro. This cannot be undone automatically.`)) return;
    let failed = '';
    for (let i = 0; i < list.length; i++) {
      setSplitProgress(`Splitting ${i + 1} of ${list.length}…`);
      try {
        const res = await fetch(`/api/admin/services/${list[i]._id}/split`, { method: 'POST' });
        const data = await res.json();
        if (!data.success) failed = `${list[i].name}: ${data.message}`;
      } catch {
        failed = `${list[i].name}: network error`;
      }
      if (failed) break;
    }
    setSplitProgress('');
    await fetchServices();
    if (failed) alert(`Stopped. ${failed}`);
  };

  const deleteService = async (id: string) => {
    if (!confirm('Are you sure?')) return;

    setDeleting(id);
    try {
      const res = await fetch(`/api/admin/services/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setServices(services.filter(s => s._id !== id));
      }
    } catch (error) {
      console.error('Error deleting service:', error);
      alert('Failed to delete service');
    } finally {
      setDeleting(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800';
      case 'draft':
        return 'bg-yellow-100 text-yellow-800';
      case 'hidden':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-blue-100 text-blue-800';
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-800">Services</h1>
        <Link href="/admin/services/new">
          <button className="flex gap-2 items-center bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition">
            <Plus size={20} />
            Add Service
          </button>
        </Link>
      </div>

      {(sharedServices.length > 0 || splitProgress) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm text-amber-900">
            {splitProgress || `${sharedServices.length} older service${sharedServices.length === 1 ? ' is' : 's are'} still shared by several branches. Split them so each branch has its own page.`}
          </p>
          <button
            onClick={() => splitServices(sharedServices)}
            disabled={!!splitProgress}
            className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            Split all by branch
          </button>
        </div>
      )}

      {misfiled.length > 0 && (
        <div className="rounded-lg border border-purple-200 bg-purple-50 px-4 py-3">
          <p className="text-sm font-semibold text-purple-900">These look like plastic surgery but are filed under another category</p>
          <div className="my-3 flex flex-wrap gap-x-5 gap-y-2">
            {misfiled.map((s) => (
              <label key={s._id} className="flex items-center gap-2 text-sm text-purple-900">
                <input
                  type="checkbox"
                  checked={!keepOut.has(s._id)}
                  onChange={() => setKeepOut((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(s._id)) next.add(s._id);
                    return next;
                  })}
                />
                {s.name} <span className="text-purple-600">({s.category})</span>
              </label>
            ))}
          </div>
          <button
            onClick={moveToPlasticSurgery}
            disabled={moving || toMove.length === 0}
            className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
          >
            {moving ? 'Moving…' : `Move ${toMove.length} to Plastic Surgery`}
          </button>
          <span className="ml-3 text-xs text-purple-800">Old page URLs redirect to the new ones.</span>
        </div>
      )}

      {/* FILTERS */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setFilter('')}
          className={`px-4 py-2 rounded-lg transition ${
            !filter
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          All Locations
        </button>
        {['chennai', 'bangalore', 'coimbatore', 'kochi'].map((location) => (
          <button
            key={location}
            onClick={() => setFilter(location)}
            className={`px-4 py-2 rounded-lg transition capitalize ${
              filter === location
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {location}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
          {['', ...SERVICE_CATEGORIES].map((c) => (
            <button
              key={c || 'all'}
              onClick={() => setCategory(c)}
              className={`text-sm font-semibold px-3 py-1.5 rounded-lg transition ${
                category === c ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {c || 'All Categories'}
            </button>
          ))}
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="text-sm border border-gray-200 rounded-lg px-3 py-2 text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="hidden">Hidden</option>
        </select>
        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name..."
            className="pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-200 w-48"
          />
        </div>
        {(category || status || search) && (
          <button
            onClick={() => { setCategory(''); setStatus(''); setSearch(''); }}
            className="text-xs text-gray-400 hover:text-blue-600 font-semibold underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* SERVICES TABLE */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader className="w-8 h-8 text-blue-600 animate-spin" />
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-lg">
          <p className="text-gray-500 mb-4">
            {category || status || filter ? 'No services match these filters' : 'No services found'}
          </p>
          {category || status ? (
            <button
              onClick={() => { setCategory(''); setStatus(''); }}
              className="bg-gray-100 text-gray-600 px-6 py-2 rounded-lg hover:bg-gray-200 mr-2"
            >
              Clear filters
            </button>
          ) : null}
          <Link href="/admin/services/new">
            <button className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700">
              Create First Service
            </button>
          </Link>
        </div>
      ) : (
        <div className="bg-white rounded-lg overflow-x-auto shadow">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Service</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Location</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Category</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Price</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Status</th>
                <th className="px-6 py-3 text-right text-sm font-semibold text-gray-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredServices.map((service) => (
                <tr key={service._id} className="hover:bg-gray-50 transition">
                  <td className="px-6 py-4">
                    <div className="flex gap-3 items-center">
                      {service.heroImage?.url && (
                        <div className="w-10 h-10 relative rounded">
                          <Image
                            src={service.heroImage.url}
                            alt={service.name}
                            fill
                            className="object-cover rounded"
                          />
                        </div>
                      )}
                      <span className="font-semibold text-gray-800">{service.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-gray-600 capitalize">
                    {(() => {
                      const cities = getServiceCities(service);
                      return cities.length > 1 ? `Shared: ${cities.length} branches` : cities[0] || '—';
                    })()}
                    {service.copiedFrom && !isCityPageIndexable(service, getServiceCities(service)[0]) && (
                      <span className="block text-xs font-semibold normal-case text-amber-700">Needs local intro</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-gray-600">{service.category}</td>
                  <td className="px-6 py-4 font-semibold text-gray-800">
                    {service.currency} {service.price}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(
                        service.status
                      )}`}
                    >
                      {service.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 flex justify-end gap-2">
                    {getServiceCities(service).length > 1 && (
                      <button
                        onClick={() => splitServices([service])}
                        disabled={!!splitProgress}
                        title="Split by branch"
                        aria-label={`Split ${service.name} by branch`}
                        className="p-2 text-amber-700 hover:bg-amber-50 rounded transition disabled:opacity-50"
                      >
                        <Split size={18} />
                      </button>
                    )}
                    <Link href={`/admin/services/${service._id}`}>
                      <button className="p-2 text-blue-600 hover:bg-blue-50 rounded transition">
                        <Edit size={18} />
                      </button>
                    </Link>
                    <button
                      onClick={() => deleteService(service._id)}
                      disabled={deleting === service._id}
                      className="p-2 text-red-600 hover:bg-red-50 rounded transition disabled:opacity-50"
                    >
                      {deleting === service._id ? (
                        <Loader size={18} className="animate-spin" />
                      ) : (
                        <Trash2 size={18} />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
