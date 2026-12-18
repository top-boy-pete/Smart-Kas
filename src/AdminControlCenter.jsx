import { useEffect, useMemo, useState } from "react";
import {
  Activity, BadgeCheck, Boxes, Check, ChevronRight, CircleDollarSign,
  ClipboardList, FileText, LayoutDashboard, LogOut, Menu, MessageSquareWarning,
  Search, ShieldCheck, Store, Truck, Users, X,
} from "lucide-react";
import {
  loadAdminAccounts, loadAdminCatalogOffers, loadAdminOrders, loadAdminShipments,
  loadAuditEvents, loadComplaints, loadFinancialApprovals, loadMerchantApplications,
  moderateAdminOffer, reviewFinancialApproval, reviewMerchantApplication,
  setAdminAccountStatus, setMerchantReviewCheck, submitFinancialApproval,
  updateAdminShipmentStatus, updateComplaint,
} from "./lib/admin.js";
import { getShipmentStatusOptions, hasStaffRole } from "./lib/admin-workflow-utils.js";

const navigation = [
  { name: "Overview", icon: LayoutDashboard, roles: [] },
  { name: "Accounts", icon: Users, roles: ["account_manager"] },
  { name: "Merchant review", icon: BadgeCheck, roles: ["merchant_reviewer"] },
  { name: "Orders", icon: ClipboardList, roles: ["operations_viewer"] },
  { name: "Hub & logistics", icon: Truck, roles: ["operations_viewer"] },
  { name: "Complaints", icon: MessageSquareWarning, roles: ["support_agent"] },
  { name: "Catalog moderation", icon: Boxes, roles: ["catalog_reviewer"] },
  { name: "Finance & risk", icon: CircleDollarSign, roles: ["finance_reviewer", "finance_approver"] },
  { name: "Reports & audit", icon: Activity, roles: ["audit_viewer"] },
];

const reviewChecks = {
  identity: "Identity and business ownership reviewed",
  market: "Market and stall details confirmed",
  location: "Physical stall and location verified",
  policy: "Merchant policies accepted",
};

function formatStatus(value = "") {
  const label = String(value).replaceAll("_", " ");
  return label ? label[0].toUpperCase() + label.slice(1) : "Unknown";
}

function displayDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function StatusTag({ children, tone = "neutral" }) {
  return <span className={`admin-status ${tone}`}>{children}</span>;
}

function Heading({ eyebrow, title, detail, action }) {
  return <div className="admin-section-heading"><div><span className="admin-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{detail}</p></div>{action}</div>;
}

function DataTable({ columns, rows, emptyMessage }) {
  return <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{rows.length ? rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={`${row.id}-${index}`}>{cell}</td>)}</tr>) : <tr><td className="admin-empty" colSpan={columns.length}>{emptyMessage}</td></tr>}</tbody></table></div>;
}

function SearchBox({ value, onChange }) {
  return <label className="admin-search"><Search size={15} /><input value={value} onChange={event => onChange(event.target.value)} placeholder="Search accounts" aria-label="Search accounts" /></label>;
}

export default function AdminControlCenter({ onExit, account }) {
  const [section, setSection] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia("(min-width: 761px)").matches);
  const [data, setData] = useState({ accounts: [], applications: [], orders: [], shipments: [], complaints: [], offers: [], approvals: [], audit: [] });
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState("All accounts");
  const [selectedId, setSelectedId] = useState(null);
  const [reason, setReason] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("All complaints");
  const [orderFilter, setOrderFilter] = useState("All");
  const [shipmentNextStatus, setShipmentNextStatus] = useState("");
  const [shipmentCarrier, setShipmentCarrier] = useState("");
  const [shipmentTrackingReference, setShipmentTrackingReference] = useState("");
  const [caseStatus, setCaseStatus] = useState("investigating");
  const [casePriority, setCasePriority] = useState("normal");
  const [claimForSelf, setClaimForSelf] = useState(false);
  const [financeType, setFinanceType] = useState("refund");
  const [financeReference, setFinanceReference] = useState("");
  const [financeAmount, setFinanceAmount] = useState("");
  const [financeReason, setFinanceReason] = useState("");

  const staffRoles = account?.staffRoles || [];
  const visibleNavigation = navigation.filter(item => item.name === "Overview" || item.roles.some(role => hasStaffRole(staffRoles, role)));
  const selectedApplication = data.applications.find(item => item.user_id === selectedId);
  const selectedComplaint = data.complaints.find(item => item.id === selectedId);
  const selectedApproval = data.approvals.find(item => item.id === selectedId);
  const selectedShipment = data.shipments.find(item => item.id === selectedId);
  const selectedOffer = data.offers.find(item => item.id === selectedId);
  const selectedAccount = data.accounts.find(item => item.id === selectedId);
  const selectedOrder = data.orders.find(item => item.id === selectedId);
  const checksComplete = selectedApplication?.checks.length === Object.keys(reviewChecks).length
    && selectedApplication.checks.every(check => check.complete);

  async function refreshData() {
    const [accounts, applications, orders, shipments, complaints, offers, approvals, audit] = await Promise.all([
      hasStaffRole(staffRoles, "account_manager") ? loadAdminAccounts() : Promise.resolve([]),
      hasStaffRole(staffRoles, "merchant_reviewer") ? loadMerchantApplications() : Promise.resolve([]),
      hasStaffRole(staffRoles, "operations_viewer") ? loadAdminOrders() : Promise.resolve([]),
      hasStaffRole(staffRoles, "operations_viewer") ? loadAdminShipments() : Promise.resolve([]),
      hasStaffRole(staffRoles, "support_agent") ? loadComplaints() : Promise.resolve([]),
      hasStaffRole(staffRoles, "catalog_reviewer") ? loadAdminCatalogOffers() : Promise.resolve([]),
      hasStaffRole(staffRoles, "finance_reviewer") || hasStaffRole(staffRoles, "finance_approver") ? loadFinancialApprovals() : Promise.resolve([]),
      hasStaffRole(staffRoles, "audit_viewer") ? loadAuditEvents() : Promise.resolve([]),
    ]);
    setData({ accounts, applications, orders, shipments, complaints, offers, approvals, audit });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    refreshData()
      .catch(loadError => { if (active) setError(loadError.message || "Could not load authorized staff data."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [staffRoles.slice().sort().join(","), account?.id]);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 761px)");
    const sync = event => setSidebarOpen(event.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  async function runAction(action, successMessage, keepSelection = successMessage === "Review check saved and audited.") {
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      if (!keepSelection) setSelectedId(null);
      setReason("");
    } catch (actionError) {
      setError(actionError.message || "The action could not be completed.");
      setActionBusy(false);
      return false;
    }
    try {
      await refreshData();
    } catch (refreshError) {
      setError(`Action saved, but staff data could not refresh: ${refreshError.message}`);
    } finally {
      setActionBusy(false);
    }
    return true;
  }

  function setAccountStatus(userId, status) {
    return runAction(() => setAdminAccountStatus(userId, status, reason.trim()), `Account ${status} and audited.`);
  }

  function submitFinanceRequest(event) {
    event.preventDefault();
    const amountMinorUnits = Math.round(Number(financeAmount) * 100);
    if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits <= 0) return;
    void runAction(
      () => submitFinancialApproval(financeType, financeReference.trim(), amountMinorUnits, financeReason.trim()),
      "Financial action submitted for independent approval.",
    ).then(saved => {
      if (saved) {
        setFinanceReference("");
        setFinanceAmount("");
        setFinanceReason("");
      }
    });
  }

  const currentIcon = navigation.find(item => item.name === section)?.icon || LayoutDashboard;
  const CurrentIcon = currentIcon;
  const visibleAccounts = useMemo(() => data.accounts.filter(row => {
    const role = row.account_type === "consumer" ? "Consumer" : "Merchant";
    return (accountFilter === "All accounts" || role === accountFilter)
      && `${row.id} ${row.full_name} ${row.email} ${row.area}`.toLowerCase().includes(search.toLowerCase());
  }), [data.accounts, accountFilter, search]);
  const visibleOrders = data.orders.filter(order => {
    if (orderFilter === "Payment pending") return order.payment_status === "pending";
    if (orderFilter === "Partial fulfillment") return order.status === "partially_fulfilled";
    if (orderFilter === "Exceptions") return ["pending_payment", "delivery_failed"].includes(order.status) || order.status.includes("delay");
    return true;
  });
  const visibleComplaints = data.complaints.filter(item => priorityFilter === "All complaints" || formatStatus(item.priority) === priorityFilter);

  function renderSection() {
    if (section === "Overview") {
      const metrics = [];
      if (hasStaffRole(staffRoles, "account_manager")) metrics.push({ label: "Customer and merchant accounts", value: data.accounts.length, icon: Users });
      if (hasStaffRole(staffRoles, "merchant_reviewer")) metrics.push({ label: "Merchant applications", value: data.applications.length, icon: Store });
      if (hasStaffRole(staffRoles, "operations_viewer")) metrics.push({ label: "Marketplace orders", value: data.orders.length, icon: ClipboardList });
      if (hasStaffRole(staffRoles, "support_agent")) metrics.push({ label: "Complaint cases", value: data.complaints.length, icon: MessageSquareWarning });
      return <>
        <Heading eyebrow="Staff operations" title="Operations overview" detail="Current workload totals from records your staff roles can access." action={hasStaffRole(staffRoles, "audit_viewer") && <button className="admin-quiet-button" type="button" onClick={() => setSection("Reports & audit")}><Activity size={15} /> View audit</button>} />
        {metrics.length ? <div className="admin-metrics">{metrics.map(({ label, value, icon: Icon }) => <article className="admin-metric" key={label}><div className="admin-metric-icon"><Icon size={17} /></div><span>{label}</span><strong>{value}</strong><small>Live database records</small></article>)}</div> : <p className="admin-hint">No overview metrics are available for your assigned staff roles.</p>}
      </>;
    }

    if (section === "Accounts") return <>
      <Heading eyebrow="People and access" title="Accounts" detail="Customer and merchant records. Staff accounts are managed separately." />
      <div className="admin-toolbar"><div className="admin-tabs">{["All accounts", "Consumer", "Merchant"].map(option => <button key={option} className={accountFilter === option ? "active" : ""} type="button" onClick={() => setAccountFilter(option)}>{option}</button>)}</div><SearchBox value={search} onChange={setSearch} /></div>
      <section className="admin-section admin-full-section"><DataTable columns={["Account", "Name", "Email", "Area / stall", "Status", "Action"]} rows={visibleAccounts.map(row => ({ id: row.id, cells: [<strong>{row.id}</strong>, row.full_name, row.email, row.area || "—", <StatusTag tone={row.account_status === "active" ? "green" : "red"}>{formatStatus(row.account_status)}</StatusTag>, <button className="admin-row-button" type="button" onClick={() => { setSelectedId(row.id); setReason(""); }}>Manage</button>] }))} emptyMessage="No accounts match this filter." /></section>
      {selectedAccount && <section className="admin-section admin-review-workbench"><div className="admin-section-title"><div><span className="admin-eyebrow">Account access</span><h2>{selectedAccount.full_name}</h2><span className="admin-subtext">{selectedAccount.email} · {formatStatus(selectedAccount.account_type)}</span></div><button className="admin-icon-action light" type="button" aria-label="Close account actions" onClick={() => setSelectedId(null)}><X size={16} /></button></div><form className="admin-workflow-form" onSubmit={event => { event.preventDefault(); void setAccountStatus(selectedAccount.id, selectedAccount.account_status === "active" ? "suspended" : "active"); }}><label className="admin-workflow-field"><span>Reason for status change</span><textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={1000} required /></label><button className="admin-approve-action" type="submit" disabled={actionBusy || reason.trim().length < 3}>{selectedAccount.account_status === "active" ? "Suspend account" : "Reactivate account"}</button></form></section>}
    </>;

    if (section === "Merchant review") return <>
      <Heading eyebrow="Trust operations" title="Merchant review" detail="Review identity, business, stall, and location checks before enabling selling." />
      <section className="admin-section admin-full-section"><DataTable columns={["Applicant", "Market / stall", "Submitted", "Checks", "Status", "Action"]} rows={data.applications.map(row => ({ id: row.user_id, cells: [<strong>{row.full_name}</strong>, `${row.market_name} · Stall ${row.stall_number}`, displayDate(row.submitted_at), `${row.checks.filter(check => check.complete).length}/${Object.keys(reviewChecks).length}`, <StatusTag>{formatStatus(row.verification_status)}</StatusTag>, ["pending", "needs_changes"].includes(row.verification_status) ? <button className="admin-row-button" type="button" onClick={() => { setSelectedId(row.user_id); setReason(""); }}>Review</button> : <span>Reviewed</span>] }))} emptyMessage="No merchant applications are available." /></section>
      {selectedApplication && <section className="admin-section admin-review-workbench"><div className="admin-section-title"><div><span className="admin-eyebrow">Application · {selectedApplication.user_id}</span><h2>{selectedApplication.full_name}</h2><span className="admin-subtext">{selectedApplication.market_name} · Stall {selectedApplication.stall_number} · {displayDate(selectedApplication.submitted_at)}</span></div><button className="admin-icon-action light" type="button" aria-label="Close merchant review" onClick={() => setSelectedId(null)}><X size={16} /></button></div><p>{selectedApplication.landmark}</p><div className="admin-merchant-evidence"><div><strong><FileText size={15} /> Identity evidence</strong><span>{formatStatus(selectedApplication.identity_document_type || "not submitted")}</span>{selectedApplication.identity_document_url && <a href={selectedApplication.identity_document_url} target="_blank" rel="noreferrer">Download identity document</a>}</div><div><strong><FileText size={15} /> Business evidence</strong><span>{formatStatus(selectedApplication.business_evidence_type || "not submitted")}</span>{selectedApplication.business_document_url && <a href={selectedApplication.business_document_url} target="_blank" rel="noreferrer">Download business evidence</a>}</div><div><strong><ShieldCheck size={15} /> Merchant policies</strong><span>{selectedApplication.accepted_policy_version || "Not accepted"}</span><small>{displayDate(selectedApplication.accepted_policy_at)}</small></div></div><div className="admin-review-checks">{Object.entries(reviewChecks).map(([id, label]) => { const check = selectedApplication.checks.find(item => item.id === id); return <label className="admin-review-check" key={id}><input type="checkbox" checked={Boolean(check?.complete)} disabled={actionBusy} onChange={event => void runAction(() => setMerchantReviewCheck(selectedApplication.user_id, id, event.target.checked, check?.notes || ""), "Review check saved and audited.")} /><span><strong>{label}</strong>{check?.notes && <small>{check.notes}</small>}</span></label>; })}</div><form className="admin-workflow-form" onSubmit={event => event.preventDefault()}><label className="admin-workflow-field"><span>Decision reason (required for changes)</span><textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={2000} /></label><div className="admin-review-footer"><span>Approval requires all four checks.</span><div><button className="admin-secondary-action" type="button" disabled={actionBusy || reason.trim().length < 3} onClick={() => void runAction(() => reviewMerchantApplication(selectedApplication.user_id, "needs_changes", reason.trim()), "Changes requested and audited.")}>Request changes</button><button className="admin-approve-action" type="button" disabled={actionBusy || !checksComplete} onClick={() => void runAction(() => reviewMerchantApplication(selectedApplication.user_id, "verified"), "Merchant approved and audited.")}>Approve merchant</button></div></div></form></section>}
    </>;

    if (section === "Orders") return <>
      <Heading eyebrow="Marketplace operations" title="Orders" detail="Persisted master orders, payment state, merchant suborders, and delivery area." />
      <div className="admin-filter-row">{["All", "Payment pending", "Partial fulfillment", "Exceptions"].map(option => <button key={option} className={`admin-filter ${orderFilter === option ? "active" : ""}`} type="button" onClick={() => setOrderFilter(option)}>{option}</button>)}</div>
      <section className="admin-section admin-full-section"><DataTable columns={["Master order", "Customer", "Merchants", "Payment", "Fulfillment", "Area", "Created"]} rows={visibleOrders.map(order => ({ id: order.id, cells: [<button className="admin-link-button" type="button" onClick={() => { setSelectedId(order.id); setReason(""); }}>{order.reference}</button>, order.customer, order.merchant_count, <StatusTag>{formatStatus(order.payment_status)}</StatusTag>, <StatusTag>{formatStatus(order.status)}</StatusTag>, order.area || "—", displayDate(order.created_at)] }))} emptyMessage="No order records match this filter." /></section>
      {selectedOrder && <section className="admin-section admin-review-workbench"><div className="admin-section-title"><div><span className="admin-eyebrow">Master order</span><h2>{selectedOrder.reference}</h2><span className="admin-subtext">{selectedOrder.customer} · {selectedOrder.area || "Area not recorded"} · {formatStatus(selectedOrder.payment_status)}</span></div><button className="admin-icon-action light" type="button" aria-label="Close order details" onClick={() => setSelectedId(null)}><X size={16} /></button></div><DataTable columns={["Merchant", "Suborder status"]} rows={selectedOrder.suborders.map(item => ({ id: item.id, cells: [item.merchant, formatStatus(item.status)] }))} emptyMessage="No merchant suborders are recorded." /></section>}
      <p className="admin-hint">Orders are read-only until payment, refund, and order-state controls are connected to their complete audited workflows.</p>
    </>;

    if (section === "Hub & logistics") return <>
      <Heading eyebrow="Distribution operations" title="Hub & Logistics" detail="Advance persisted shipment records through validated hub and delivery states." />
      <section className="admin-section admin-full-section"><DataTable columns={["Shipment", "Order", "Merchant", "Customer area", "Status", "Carrier", "Tracking", "Updated", "Action"]} rows={data.shipments.map(row => ({ id: row.id, cells: [<strong>{row.id}</strong>, row.order, row.merchant, row.area || "—", <StatusTag>{formatStatus(row.status)}</StatusTag>, row.carrier || "—", row.tracking_reference || "—", displayDate(row.created_at), getShipmentStatusOptions(row.status).length ? <button className="admin-row-button" type="button" onClick={() => { setSelectedId(row.id); setShipmentNextStatus(getShipmentStatusOptions(row.status)[0]); setShipmentCarrier(row.carrier || ""); setShipmentTrackingReference(row.tracking_reference || ""); setReason(""); }}>Update</button> : <span>Complete</span>] }))} emptyMessage="No shipment records are available." /></section>
      {selectedShipment && <form className="admin-section admin-workflow-form" onSubmit={event => { event.preventDefault(); if (shipmentNextStatus) void runAction(() => updateAdminShipmentStatus(selectedShipment.id, shipmentNextStatus, reason.trim(), shipmentCarrier.trim(), shipmentTrackingReference.trim()), "Shipment update saved and audited."); }}><div className="admin-section-title"><div><span className="admin-eyebrow">Shipment update</span><h2>{selectedShipment.order}</h2></div><button className="admin-icon-action light" type="button" aria-label="Close shipment update" onClick={() => setSelectedId(null)}><X size={16} /></button></div><label className="admin-workflow-field"><span>Next status</span><select value={shipmentNextStatus} onChange={event => setShipmentNextStatus(event.target.value)} required>{getShipmentStatusOptions(selectedShipment.status).map(status => <option key={status} value={status}>{formatStatus(status)}</option>)}</select></label>{shipmentNextStatus === "dispatched" && <><label className="admin-workflow-field"><span>Carrier</span><input value={shipmentCarrier} onChange={event => setShipmentCarrier(event.target.value)} maxLength={120} required /></label><label className="admin-workflow-field"><span>Tracking reference</span><input value={shipmentTrackingReference} onChange={event => setShipmentTrackingReference(event.target.value)} maxLength={200} required /></label></>}<label className="admin-workflow-field"><span>Reason / evidence</span><textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={1000} required /></label><button className="admin-approve-action" type="submit" disabled={actionBusy || !shipmentNextStatus || reason.trim().length < 3 || shipmentNextStatus === "dispatched" && (!shipmentCarrier.trim() || !shipmentTrackingReference.trim())}>Save shipment update</button></form>}
      <p className="admin-hint">Delivery completion remains unavailable until proof-of-delivery evidence can be recorded.</p>
    </>;

    if (section === "Complaints") return <>
      <Heading eyebrow="Customer care" title="Complaints & Disputes" detail="Review order-linked cases, assign ownership, and record staff notes." />
      <div className="admin-toolbar"><div className="admin-tabs">{["All complaints", "High", "Normal", "Low"].map(option => <button key={option} className={priorityFilter === option ? "active" : ""} type="button" onClick={() => setPriorityFilter(option)}>{option}</button>)}</div></div>
      <section className="admin-section admin-full-section"><DataTable columns={["Case", "Issue", "Order", "Customer", "Priority", "Status", "Action"]} rows={visibleComplaints.map(row => ({ id: row.id, cells: [<strong>{row.id}</strong>, row.subject, row.order_reference || "—", row.customer_name, formatStatus(row.priority), <StatusTag>{formatStatus(row.status)}</StatusTag>, <button className="admin-row-button" type="button" onClick={() => { setSelectedId(row.id); setReason(""); setCaseStatus(row.status); setCasePriority(row.priority); }}>Open</button>] }))} emptyMessage="No complaint cases match this filter." /></section>
      {selectedComplaint && <section className="admin-section admin-review-workbench"><div className="admin-section-title"><div><span className="admin-eyebrow">Case · {selectedComplaint.id}</span><h2>{selectedComplaint.subject}</h2><span className="admin-subtext">{selectedComplaint.customer_name} · {selectedComplaint.order_reference || "No order reference"}</span></div><button className="admin-icon-action light" type="button" aria-label="Close complaint" onClick={() => setSelectedId(null)}><X size={16} /></button></div><p>{selectedComplaint.description}</p><div className="admin-case-timeline">{selectedComplaint.events.map(event => <div key={event.id}><strong>{formatStatus(event.event_type)}</strong><span>{event.event_note}</span><small>{displayDate(event.created_at)}</small></div>)}</div><form className="admin-workflow-form" onSubmit={event => { event.preventDefault(); void runAction(() => updateComplaint(selectedComplaint.id, caseStatus, casePriority, claimForSelf, reason.trim()), "Complaint update saved and audited."); }}><label className="admin-workflow-field"><span>Status</span><select value={caseStatus} onChange={event => setCaseStatus(event.target.value)}>{["open", "investigating", "waiting_on_customer", "resolved", "closed"].map(value => <option key={value} value={value}>{formatStatus(value)}</option>)}</select></label><label className="admin-workflow-field"><span>Priority</span><select value={casePriority} onChange={event => setCasePriority(event.target.value)}>{["low", "normal", "high"].map(value => <option key={value} value={value}>{formatStatus(value)}</option>)}</select></label><label className="admin-review-check"><input type="checkbox" checked={claimForSelf} onChange={event => setClaimForSelf(event.target.checked)} /><span>Assign this case to me</span></label><label className="admin-workflow-field"><span>Internal note / resolution reason</span><textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={2000} required /></label><button className="admin-approve-action" type="submit" disabled={actionBusy || reason.trim().length < 3}>Save case update</button></form></section>}
    </>;

    if (section === "Catalog moderation") return <>
      <Heading eyebrow="Catalog quality" title="Catalog moderation" detail="Manage visibility for real merchant offers. Moderation changes and reasons are audited." />
      <section className="admin-section admin-full-section"><DataTable columns={["Offer", "Product", "Category", "Merchant", "Stock", "Status", "Action"]} rows={data.offers.map(row => ({ id: row.id, cells: [<strong>{row.id}</strong>, row.product, row.category, row.merchant, row.quantity, <StatusTag tone={row.active ? "green" : "warning"}>{row.active ? "Active" : "Hidden"}</StatusTag>, <button className="admin-row-button" type="button" onClick={() => { setSelectedId(row.id); setReason(""); }}>{row.active ? "Hide" : "Review"}</button>] }))} emptyMessage="No merchant offers are available for review." /></section>
      {selectedOffer && <section className="admin-section admin-review-workbench"><div className="admin-section-title"><div><span className="admin-eyebrow">Offer moderation</span><h2>{selectedOffer.product}</h2><span className="admin-subtext">{selectedOffer.merchant} · {selectedOffer.quantity} in stock · merchant {formatStatus(selectedOffer.merchant_status)}</span></div><button className="admin-icon-action light" type="button" aria-label="Close catalog moderation" onClick={() => setSelectedId(null)}><X size={16} /></button></div><form className="admin-workflow-form" onSubmit={event => { event.preventDefault(); void runAction(() => moderateAdminOffer(selectedOffer.id, !selectedOffer.active, reason.trim()), `Offer ${selectedOffer.active ? "hidden" : "restored"} and audited.`); }}><label className="admin-workflow-field"><span>Moderation reason</span><textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={1000} required /></label><button className="admin-approve-action" type="submit" disabled={actionBusy || reason.trim().length < 3}>{selectedOffer.active ? "Hide offer" : "Restore offer"}</button></form></section>}
      <p className="admin-hint">Visibility changes apply to this merchant offer only. Duplicate and authenticity flags are not inferred without recorded evidence.</p>
    </>;

    if (section === "Finance & risk") {
      const canRequest = hasStaffRole(staffRoles, "finance_reviewer");
      const canApprove = hasStaffRole(staffRoles, "finance_approver");
      const money = value => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(Number(value) / 100);
      return <>
        <Heading eyebrow="Restricted operations" title="Finance & risk" detail="Approval requests are recorded for independent review; approval does not execute payments or payouts." />
        {canRequest && <form className="admin-section admin-workflow-form" onSubmit={submitFinanceRequest}><div className="admin-workflow-grid"><label className="admin-workflow-field"><span>Action</span><select value={financeType} onChange={event => setFinanceType(event.target.value)}><option value="refund">Refund</option><option value="payout_release">Payout release</option><option value="payment_adjustment">Payment adjustment</option></select></label><label className="admin-workflow-field"><span>Payment / payout reference</span><input value={financeReference} onChange={event => setFinanceReference(event.target.value)} maxLength={200} required /></label><label className="admin-workflow-field"><span>Amount (NGN)</span><input type="number" min="0.01" step="0.01" value={financeAmount} onChange={event => setFinanceAmount(event.target.value)} required /></label><label className="admin-workflow-field wide"><span>Reason and evidence summary</span><textarea value={financeReason} onChange={event => setFinanceReason(event.target.value)} minLength={3} maxLength={2000} required /></label></div><button className="admin-approve-action" type="submit" disabled={actionBusy}>Submit for independent approval</button></form>}
        <section className="admin-section admin-full-section"><DataTable columns={["Requested", "Action", "Reference", "Amount", "Requester", "Status", "Decision"]} rows={data.approvals.map(row => ({ id: row.id, cells: [displayDate(row.created_at), formatStatus(row.action_type), row.target_reference, money(row.amount_minor_units), row.requester_name, <StatusTag>{formatStatus(row.status)}</StatusTag>, row.status === "pending" && canApprove && row.requested_by !== account.id ? <button className="admin-row-button" type="button" onClick={() => { setSelectedId(row.id); setReason(""); }}>Review</button> : row.review_reason || "—"] }))} emptyMessage="No financial action requests." /></section>
        {selectedApproval && <section className="admin-section admin-review-workbench"><div className="admin-section-title"><div><span className="admin-eyebrow">Independent approval</span><h2>{formatStatus(selectedApproval.action_type)} · {money(selectedApproval.amount_minor_units)}</h2><span className="admin-subtext">{selectedApproval.target_reference} · requested by {selectedApproval.requester_name}</span></div></div><p>{selectedApproval.request_reason}</p><form className="admin-workflow-form" onSubmit={event => { event.preventDefault(); void runAction(() => reviewFinancialApproval(selectedApproval.id, event.nativeEvent.submitter.value, reason.trim()), "Financial decision saved. No funds were moved."); }}><label className="admin-workflow-field"><span>Decision reason</span><textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={2000} required /></label><div className="admin-review-footer"><button className="admin-secondary-action" type="submit" value="rejected" disabled={actionBusy || reason.trim().length < 3}>Reject</button><button className="admin-approve-action" type="submit" value="approved" disabled={actionBusy || reason.trim().length < 3}>Approve request</button></div></form></section>}
      </>;
    }

    return <>
      <Heading eyebrow="Performance & accountability" title="Reports & Audit" detail="Recent recorded staff actions. Operational trends are not shown unless backed by collected data." />
      <section className="admin-section admin-full-section"><div className="admin-section-title"><div><span className="admin-eyebrow">Security trail</span><h2>Recent audit events</h2></div></div><DataTable columns={["Time", "Staff role", "Action", "Target", "Details"]} rows={data.audit.map(row => ({ id: row.id, cells: [row.time || displayDate(row.created_at), row.role || row.actor_role, row.action, row.target || `${row.entity_type} · ${row.entity_id}`, row.approval || JSON.stringify(row.details)] }))} emptyMessage="No audit events are visible to your account." /></section>
    </>;
  }

  return <div className="admin-app">
    <header className="admin-topbar"><div className="admin-brand"><button className="admin-menu-toggle" type="button" aria-label="Toggle administration menu" aria-controls="admin-sidebar" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(open => !open)}><Menu size={19} /></button><img src="/smk.jpeg" alt="Smart Kasua" /><span>Control center</span></div></header>
    <div className={`admin-frame ${sidebarOpen ? "" : "sidebar-closed"}`}>
      <aside className="admin-sidebar" id="admin-sidebar"><div className="admin-sidebar-heading">OPERATIONS</div><nav aria-label="Administration sections">{visibleNavigation.map(item => { const Icon = item.icon; return <button key={item.name} type="button" className={`admin-nav-item ${section === item.name ? "active" : ""}`} onClick={() => { setSection(item.name); setSelectedId(null); if (window.matchMedia("(max-width: 760px)").matches) setSidebarOpen(false); }}><Icon size={16} /><span>{item.name}</span>{item.name === "Complaints" && <b>{data.complaints.length}</b>}</button>; })}</nav><div className="admin-staff-card"><div className="admin-staff-avatar">{(account?.name || "KS").slice(0, 1).toUpperCase()}</div><div><strong>{account?.name}</strong><span>{staffRoles.map(formatStatus).join(" · ")}</span></div></div><button className="admin-logout" type="button" onClick={onExit}><LogOut size={15} /> Sign out</button></aside>
      <main className="admin-main"><div className="admin-main-top"><div className="admin-breadcrumb"><CurrentIcon size={15} /><span>Control center</span><ChevronRight size={13} /><strong>{section}</strong></div></div><div className="admin-demo-notice"><ShieldCheck size={15} /><span>{hasStaffRole(staffRoles, "technical_control") ? <><strong>Technical control access.</strong> This account can use every current staff section and operation. Sensitive actions remain audited, and financial requests cannot be self-approved.</> : <><strong>Role-scoped staff workspace.</strong> Reads and changes require assigned permissions; financial actions need independent approval.</>}</span></div>{loading && <div className="admin-demo-notice" role="status">Loading authorized staff data...</div>}{error && <div className="admin-demo-notice" role="alert">{error}</div>}{notice && <div className="admin-demo-notice success" role="status"><Check size={15} /> {notice}</div>}{renderSection()}</main>
    </div>
  </div>;
}