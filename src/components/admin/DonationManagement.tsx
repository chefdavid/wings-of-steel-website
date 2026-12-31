import { useState, useEffect } from 'react';
import { useDonations } from '../../hooks/useDonations';
import { Download, Search, Filter, Mail, X, CheckCircle, AlertCircle, Eye, EyeOff, Trash2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import NoteVisibility from './NoteVisibility';
import DonationAnalysis, { RANGES, rangeBounds, type AnalysisRange } from './DonationAnalysis';

const DonationManagement = () => {
  const [filterType, setFilterType] = useState<'all' | 'one-time' | 'recurring'>('all');
  const [filterStatus, setFilterStatus] = useState<'active' | 'all' | 'pending' | 'succeeded' | 'failed' | 'canceled'>('active');
  // One period drives both the Money in panel and the table below it.
  const [range, setRange] = useState<AnalysisRange>('30d');
  const [filterEvent, setFilterEvent] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDonation, setSelectedDonation] = useState<any>(null);
  const [syncing, setSyncing] = useState(false);

  const { donations: fetchedDonations, statistics, loading, refetch } = useDonations({
    type: filterType === 'all' ? undefined : filterType,
    status: filterStatus === 'all' || filterStatus === 'active' ? undefined : filterStatus,
    hideAbandoned: filterStatus === 'active',
    search: searchTerm || undefined,
    // 'player-donation' is not a stored tag: it is a general donation that names a player or coach.
    eventTag: filterEvent === 'all' ? undefined : filterEvent === 'player-donation' ? 'general-donation' : filterEvent,
    excludeEventTagPrefix: filterEvent === 'all' ? 'topgolf' : undefined,
  });

  // A gift made in a player's or coach's name is stored as a general donation
  // with player_name set. The admin calls it what it is.
  const rangeStart = rangeBounds(range).start;
  const donations = fetchedDonations.filter((d) => {
    if (rangeStart && new Date(d.created_at) < rangeStart) return false;
    if (filterEvent === 'player-donation') return !!d.player_name;
    if (filterEvent === 'general-donation') return !d.player_name;
    return true;
  });

  const syncPendingPayments = async () => {
    setSyncing(true);
    try {
      const response = await fetch('/.netlify/functions/sync-pending-payments');
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.details || result.error || 'Sync failed');
      }

      if (result.total === 0) {
        alert('No pending payments to sync.');
      } else {
        alert(
          `Checked ${result.total} pending payment(s): ` +
          `${result.updated} paid, ${result.abandoned} abandoned, ` +
          `${result.failed} failed, ${result.stillPending} still pending.`
        );
        refetch();
      }
    } catch (error) {
      console.error('Error syncing payments:', error);
      alert('Failed to sync payments. Check console for details.');
    } finally {
      setSyncing(false);
    }
  };

  const exportToCSV = () => {
    const headers = [
      'Date',
      'Donor Name',
      'Email',
      'Phone',
      'Company',
      'Amount',
      'Type',
      'Event',
      'Team',
      'Player Name',
      'Anonymous',
      'Status',
      'Payment Intent ID',
      'Subscription ID'
    ];

    const rows = donations.map(d => [
      new Date(d.created_at).toLocaleDateString(),
      d.donor_name,
      d.donor_email,
      d.donor_phone || '',
      d.company_name || '',
      `$${d.amount.toFixed(2)}`,
      d.donation_type,
      eventLabel(d, true),
      d.team_type ? teamLabel(d.team_type) : '',
      d.player_name || '',
      d.is_anonymous ? 'Yes' : 'No',
      statusLabel(d.payment_status),
      d.stripe_payment_intent_id,
      d.stripe_subscription_id || ''
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `donations-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  // 'canceled' is what the sync sets on a checkout nobody finished.
  const statusLabel = (status: string) => (status === 'canceled' ? 'abandoned' : status);

  const teamLabel = (team: string) => (team === 'adult' ? 'Adult Team' : 'Youth Team');

  const formatDateTime = (value: string) =>
    new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  const isGeneral = (d: any) => !d.event_tag || d.event_tag === 'general-donation';

  // One place for the event name, used by the table, the detail view and the CSV.
  const eventLabel = (d: any, long = false): string => {
    const tag = d.event_tag;
    if (isGeneral(d)) {
      if (!d.player_name) return 'General Donation';
      return /^coach\s/i.test(d.player_name) ? 'Coach Donation' : 'Player Donation';
    }
    if (tag === 'topgolf-oct-2026') return long ? 'Topgolf Fundraiser — Oct 25, 2026' : 'Topgolf — Oct 2026';
    if (tag === 'topgolf-youth') return long ? 'Topgolf Fundraiser — Youth Team' : 'Topgolf — Youth';
    if (tag === 'topgolf-adult') return long ? 'Topgolf Fundraiser — Adult Team' : 'Topgolf — Adult';
    if (tag === 'hockey-for-a-cause') return 'Hockey for a Cause';
    if (tag === 'car-decals-2026-27') return 'Car Decals';
    if (tag === 'have-my-back-2026-27') return 'Have My Back for Nationals';
    if (tag === 'golf-outing') {
      return !long && d.message?.startsWith('Golf Outing Sponsorship:')
        ? d.message.replace('Golf Outing Sponsorship: ', '')
        : 'Golf Outing';
    }
    return tag.replace(/-/g, ' ');
  };

  // A general gift may include the optional card-fee top-up (2.9% + 30c, see
  // create-donation-payment.js). The row stores only the total, so split it
  // back out when it undoes to a whole dollar.
  const feeSplit = (d: any): { gift: number; fee: number } | null => {
    if (!isGeneral(d)) return null;
    const total = Number(d.amount);
    const gift = total * (1 - 0.029) - 0.3;
    const whole = Math.round(gift);
    return whole > 0 && Math.abs(gift - whole) < 0.02 && Math.abs(total - whole) > 0.05
      ? { gift: whole, fee: total - whole }
      : null;
  };

  // What the money was for, in plain words, one fact per line.
  const describe = (d: any): string[] => {
    const lines: string[] = [];
    if (Array.isArray(d.order_items) && d.order_items.length) {
      lines.push(
        d.order_items
          .map((i: any) => `${i.quantity ?? i.qty ?? 1} x #${i.number ?? i.jersey_number ?? '?'}`)
          .join(', ') + ' decals'
      );
    } else if (d.ticket_count) {
      const each = d.ticket_amount && d.ticket_count ? Number(d.ticket_amount) / Number(d.ticket_count) : null;
      lines.push(
        `${d.ticket_count} ${d.ticket_count === 1 ? 'ticket' : 'tickets'}` +
          (each ? ` at ${formatCurrency(each)}` : '') +
          (Number(d.addon_donation) > 0 ? ` + ${formatCurrency(Number(d.addon_donation))} donation` : '')
      );
    }
    const split = feeSplit(d);
    if (split) lines.push(`${formatCurrency(split.gift)} gift + ${formatCurrency(split.fee)} card fee covered`);
    // On an event or decal order player_name is the buyer's player, not an honoree.
    if (d.player_name) lines.push(isGeneral(d) ? `In honor of ${d.player_name}` : `Player: ${d.player_name}`);
    if (d.company_name) lines.push(d.company_name);
    if (d.donation_type === 'recurring') lines.push('Monthly gift');
    if (d.message) lines.push(`"${d.message.length > 70 ? `${d.message.slice(0, 70)}...` : d.message}"`);
    if (d.reminder_sent_at) lines.push(`Reminder emailed ${formatDateTime(d.reminder_sent_at)}`);
    if (d.fulfilled_at) lines.push(`Fulfilled ${formatDateTime(d.fulfilled_at)}`);
    return lines;
  };

  const stripeLink = (d: any) =>
    d.stripe_payment_intent_id ? `https://dashboard.stripe.com/payments/${d.stripe_payment_intent_id}` : null;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const deleteDonation = async (id: string) => {
    if (!confirm('Are you sure you want to delete this donation record? This action cannot be undone.')) {
      return;
    }

    try {
      const { error } = await supabase
        .from('donations')
        .delete()
        .eq('id', id);

      if (error) throw error;

      setSelectedDonation(null);
      refetch();
    } catch (error: any) {
      console.error('Error deleting donation:', error);
      alert('Failed to delete donation: ' + error.message);
    }
  };

  if (loading && !donations.length) {
    return (
      <div className="p-6 text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-steel-blue mx-auto"></div>
        <p className="mt-4 text-gray-600">Loading donations...</p>
      </div>
    );
  }

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold text-dark-steel">Donation Management</h1>
          <div className="flex gap-3">
            <button
              onClick={syncPendingPayments}
              disabled={syncing}
              className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={20} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync Payments'}
            </button>
            <button
              onClick={exportToCSV}
              className="flex items-center gap-2 bg-steel-blue text-white px-4 py-2 rounded-lg hover:bg-dark-steel transition-colors"
            >
              <Download size={20} />
              Export CSV
            </button>
          </div>
        </div>

        <DonationAnalysis range={range} onRange={setRange} />

        {/* All-time totals */}
        {statistics && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Total Raised</p>
                  <p className="text-2xl font-bold text-dark-steel">{formatCurrency(statistics.total_raised)}</p>
                </div>
                <div className="bg-green-100 p-3 rounded-full">
                  <CheckCircle className="text-green-600" size={24} />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Total Donations</p>
                  <p className="text-2xl font-bold text-dark-steel">{statistics.total_donations}</p>
                </div>
                <div className="bg-blue-100 p-3 rounded-full">
                  <CheckCircle className="text-blue-600" size={24} />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Unique Donors</p>
                  <p className="text-2xl font-bold text-dark-steel">{statistics.unique_donors}</p>
                </div>
                <div className="bg-purple-100 p-3 rounded-full">
                  <CheckCircle className="text-purple-600" size={24} />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Average Donation</p>
                  <p className="text-2xl font-bold text-dark-steel">{formatCurrency(statistics.average_donation)}</p>
                </div>
                <div className="bg-yellow-100 p-3 rounded-full">
                  <CheckCircle className="text-yellow-600" size={24} />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Recurring</p>
                  <p className="text-2xl font-bold text-dark-steel">{statistics.recurring_count}</p>
                  <p className="text-xs text-gray-500">{formatCurrency(statistics.recurring_total)}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">One-Time</p>
                  <p className="text-2xl font-bold text-dark-steel">{statistics.one_time_count}</p>
                  <p className="text-xs text-gray-500">{formatCurrency(statistics.one_time_total)}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Company Donations</p>
                  <p className="text-2xl font-bold text-dark-steel">{statistics.company_donations}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">Player Honors</p>
                  <p className="text-2xl font-bold text-dark-steel">{statistics.player_honor_donations}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="text"
                placeholder="Search by name, email, company..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-steel-blue focus:border-transparent"
              />
            </div>

            <select
              value={filterEvent}
              onChange={(e) => setFilterEvent(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-steel-blue focus:border-transparent"
            >
              <option value="all">All Events</option>
              <option value="general-donation">General Donations</option>
              <option value="player-donation">Player &amp; Coach Donations</option>
              <option value="car-decals-2026-27">Car Decals</option>
              <option value="have-my-back-2026-27">Have My Back for Nationals</option>
              <option value="hockey-for-a-cause">Hockey for a Cause</option>
              <option value="golf-outing">Golf Outing</option>
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as any)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-steel-blue focus:border-transparent"
            >
              <option value="all">All Types</option>
              <option value="one-time">One-Time</option>
              <option value="recurring">Recurring</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-steel-blue focus:border-transparent"
            >
              <option value="active">Hide Abandoned</option>
              <option value="all">All Statuses</option>
              <option value="succeeded">Succeeded</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="canceled">Abandoned</option>
            </select>

            <select
              value={range}
              onChange={(e) => setRange(e.target.value as AnalysisRange)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-steel-blue focus:border-transparent"
            >
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Donations Table */}
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Donor</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Amount</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Event</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Details</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {donations.map((donation) => (
                  <tr key={donation.id} className="hover:bg-gray-50">
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {new Date(donation.created_at).toLocaleDateString()}
                      <div className="text-xs text-gray-500">
                        {new Date(donation.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <div>
                        <div className="text-sm font-medium text-gray-900">
                          {donation.is_anonymous ? 'Anonymous' : donation.donor_name}
                        </div>
                        <div className="text-sm text-gray-500">{donation.donor_email}</div>
                        {donation.donor_phone && <div className="text-xs text-gray-500">{donation.donor_phone}</div>}
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">
                      {formatCurrency(donation.amount)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        isGeneral(donation)
                          ? donation.player_name
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-purple-100 text-purple-800'
                          : (donation.event_tag ?? "").startsWith("topgolf")
                          ? 'bg-emerald-100 text-emerald-800'
                          : donation.event_tag === 'hockey-for-a-cause'
                          ? 'bg-red-100 text-red-800'
                          : donation.event_tag === 'golf-outing'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-slate-100 text-slate-800'
                      }`}>
                        {eventLabel(donation)}
                      </span>
                      {donation.team_type && (
                        <span className="ml-2 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-sky-100 text-sky-800">
                          {donation.team_type === 'adult' ? 'Adult' : 'Youth'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-sm text-gray-700 min-w-[14rem] max-w-xs">
                      {describe(donation).length ? (
                        describe(donation).map((line, i) => (
                          <div key={i} className={i === 0 ? 'text-gray-900' : 'text-xs text-gray-500'}>
                            {line}
                          </div>
                        ))
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        donation.donation_type === 'recurring'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-gray-100 text-gray-800'
                      }`}>
                        {donation.donation_type === 'recurring' ? 'Recurring' : 'One-Time'}
                      </span>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        donation.payment_status === 'succeeded'
                          ? 'bg-green-100 text-green-800'
                          : donation.payment_status === 'pending'
                          ? 'bg-yellow-100 text-yellow-800'
                          : donation.payment_status === 'canceled'
                          ? 'bg-gray-100 text-gray-600'
                          : 'bg-red-100 text-red-800'
                      }`}>
                        {statusLabel(donation.payment_status)}
                      </span>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm">
                      <button
                        onClick={() => setSelectedDonation(donation)}
                        className="text-steel-blue hover:text-dark-steel mr-3"
                      >
                        View
                      </button>
                      <button
                        onClick={() => deleteDonation(donation.id)}
                        className="text-red-600 hover:text-red-800"
                        title="Delete donation"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {donations.length === 0 && (
              <div className="text-center py-12 text-gray-500">
                No donations found matching your filters.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Detail Modal */}
      {selectedDonation && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex justify-between items-start mb-4">
              <h2 className="text-2xl font-bold text-dark-steel">Donation Details</h2>
              <button
                onClick={() => setSelectedDonation(null)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X size={24} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-gray-500">Donor Name</label>
                  <p className="text-gray-900">{selectedDonation.is_anonymous ? 'Anonymous' : selectedDonation.donor_name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Email</label>
                  <p className="text-gray-900">{selectedDonation.donor_email}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Phone</label>
                  <p className="text-gray-900">{selectedDonation.donor_phone || 'Not provided'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Company</label>
                  <p className="text-gray-900">{selectedDonation.company_name || 'Not provided'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Amount</label>
                  <p className="text-gray-900 font-bold">{formatCurrency(selectedDonation.amount)}</p>
                  {feeSplit(selectedDonation) && (
                    <p className="text-xs text-gray-500">
                      {formatCurrency(feeSplit(selectedDonation)!.gift)} gift + {formatCurrency(feeSplit(selectedDonation)!.fee)} card fee covered
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Date</label>
                  <p className="text-gray-900">{formatDateTime(selectedDonation.created_at)}</p>
                </div>
                {selectedDonation.ticket_count ? (
                  <div>
                    <label className="text-sm font-medium text-gray-500">Order</label>
                    <p className="text-gray-900">{describe(selectedDonation)[0]}</p>
                  </div>
                ) : null}
                {selectedDonation.reminder_sent_at && (
                  <div>
                    <label className="text-sm font-medium text-gray-500">Reminder email</label>
                    <p className="text-gray-900">Sent {formatDateTime(selectedDonation.reminder_sent_at)}</p>
                  </div>
                )}
                <div>
                  <label className="text-sm font-medium text-gray-500">Type</label>
                  <p className="text-gray-900 capitalize">{selectedDonation.donation_type}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Event</label>
                  <p className="text-gray-900 capitalize">{eventLabel(selectedDonation, true)}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Team</label>
                  <p className="text-gray-900">
                    {selectedDonation.team_type ? teamLabel(selectedDonation.team_type) : 'Not specified'}
                  </p>
                </div>
                {selectedDonation.player_name && (
                  <div>
                    <label className="text-sm font-medium text-gray-500">In Honor Of</label>
                    <p className="text-gray-900">{selectedDonation.player_name}</p>
                  </div>
                )}
                <div>
                  <label className="text-sm font-medium text-gray-500">Status</label>
                  <p className="text-gray-900 capitalize">{statusLabel(selectedDonation.payment_status)}</p>
                </div>
              </div>

              {selectedDonation.message && (
                <div>
                  <label className="text-sm font-medium text-gray-500">Message</label>
                  <p className="text-gray-900 bg-gray-50 p-3 rounded">{selectedDonation.message}</p>
                  {isGeneral(selectedDonation) && selectedDonation.payment_status === 'succeeded' && selectedDonation.player_name && !/^coach\s/i.test(selectedDonation.player_name) && (
                    <NoteVisibility
                      key={selectedDonation.id}
                      donationId={selectedDonation.id}
                      shown={selectedDonation.show_on_site !== false}
                      onChange={(shown) => {
                        setSelectedDonation({ ...selectedDonation, show_on_site: shown });
                        refetch();
                      }}
                    />
                  )}
                </div>
              )}

              <div>
                <label className="text-sm font-medium text-gray-500">Payment Intent ID</label>
                <p className="text-gray-900 font-mono text-xs">{selectedDonation.stripe_payment_intent_id}</p>
                {stripeLink(selectedDonation) && (
                  <a
                    href={stripeLink(selectedDonation)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-steel-blue hover:text-dark-steel underline"
                  >
                    Open in Stripe
                  </a>
                )}
              </div>

              {selectedDonation.stripe_subscription_id && (
                <div>
                  <label className="text-sm font-medium text-gray-500">Subscription ID</label>
                  <p className="text-gray-900 font-mono text-xs">{selectedDonation.stripe_subscription_id}</p>
                </div>
              )}

              <div className="flex justify-between pt-4 border-t">
                <button
                  onClick={() => deleteDonation(selectedDonation.id)}
                  className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors"
                >
                  <Trash2 size={18} />
                  Delete
                </button>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      window.open(`mailto:${selectedDonation.donor_email}?subject=Thank you for your donation to Wings of Steel`, '_blank');
                    }}
                    className="flex items-center gap-2 bg-steel-blue text-white px-4 py-2 rounded-lg hover:bg-dark-steel transition-colors"
                  >
                    <Mail size={18} />
                    Send Email
                  </button>
                  <button
                    onClick={() => setSelectedDonation(null)}
                    className="bg-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-400 transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DonationManagement;



