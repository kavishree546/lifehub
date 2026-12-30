import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  ArrowLeft, 
  Download, 
  Trash2, 
  Sparkles, 
  Calendar, 
  Tag, 
  AlignLeft, 
  Database,
  Edit,
  Check,
  FileText,
  AlertCircle
} from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';
import ShareManager from '../components/ShareManager';
import { apiUrl } from '../config/api';

const DocumentDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editExpiry, setEditExpiry] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchDocument = async () => {
    try {
      const res = await axios.get(`/api/documents/${id}`);
      if (res.data.success) {
        const d = res.data.document;
        setDoc(d);
        setEditName(d.name);
        setEditNotes(d.notes);
        setEditTags(d.tags.join(', '));
        setEditExpiry(d.expiryDate ? d.expiryDate.split('T')[0] : '');
      }
    } catch (err) {
      console.error('Error fetching document details:', err.message);
      setError(err.response?.data?.message || 'Failed to fetch document details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocument();
  }, [id]);

  // Handle Updates (notes, tags, expiryDate, name)
  const handleVerifyField = async (fieldKey, currentVal) => {
    const updated = window.prompt(`Verify or correct "${fieldKey}":`, currentVal ?? '');
    if (updated === null) return;
    try {
      const res = await axios.put(`/api/documents/${id}/verify-field`, {
        fieldKey,
        value: updated
      });
      if (res.data.success) setDoc(res.data.document);
    } catch (err) {
      console.error('Error verifying field:', err.message);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await axios.put(`/api/documents/${id}`, {
        name: editName,
        notes: editNotes,
        tags: editTags,
        expiryDate: editExpiry || null
      });

      if (res.data.success) {
        setDoc(res.data.document);
        setIsEditing(false);
      }
    } catch (err) {
      console.error('Error updating document details:', err.message);
    } finally {
      setSaving(false);
    }
  };

  // Handle Delete
  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to permanently delete this document from your vault?')) {
      return;
    }

    try {
      const res = await axios.delete(`/api/documents/${id}`);
      if (res.data.success) {
        navigate('/vault');
      }
    } catch (err) {
      console.error('Error deleting document:', err.message);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 rounded-full border-4 border-indigo-500/20"></div>
          <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 border-r-indigo-500 animate-spin"></div>
        </div>
        <p className="mt-4 text-slate-400 font-display text-sm">Retrieving document records...</p>
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium">
        {error || 'Document could not be parsed.'}
      </div>
    );
  }

  const hasExtractedData = doc.extractedData && Object.keys(doc.extractedData).length > 0;

  return (
    <div className="space-y-6 sm:space-y-8">
      
      {/* Top Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate('/vault')}
          className="inline-flex items-center text-xs font-semibold text-slate-400 hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Vault
        </button>

        <div className="flex items-center space-x-2">
          <a href={apiUrl(doc.fileUrl)} target="_blank" rel="noopener noreferrer">
            <Button variant="secondary" size="sm" icon={Download}>
              Download Original
            </Button>
          </a>
          <Button variant="danger" size="sm" icon={Trash2} onClick={handleDelete}>
            Delete Document
          </Button>
        </div>
      </div>

      {/* Main Info Block */}
      <Card className="border-slate-800">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-6">
          <div className="flex items-start space-x-4 min-w-0">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/5">
              <FileText className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              {isEditing ? (
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="block w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-base font-bold text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 max-w-sm"
                />
              ) : (
                <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white truncate pr-6">{doc.name}</h2>
              )}
              <p className="text-xs text-slate-500 mt-1.5">
                Category: <span className="text-slate-400 font-semibold">{doc.category}</span> • 
                Uploaded {new Date(doc.uploadDate).toLocaleDateString()}
              </p>
            </div>
          </div>

          {/* Edit status indicator */}
          <div className="flex items-center space-x-2 shrink-0 md:self-center">
            {isEditing ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => setIsEditing(false)}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" icon={Check} loading={saving} onClick={handleSave}>
                  Save Changes
                </Button>
              </>
            ) : (
              <Button variant="secondary" size="sm" icon={Edit} onClick={() => setIsEditing(true)}>
                Edit Details
              </Button>
            )}
          </div>
        </div>

        {/* Processing status banner */}
        {doc.processingStatus !== 'completed' && (
          <div className="mt-5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start space-x-3 text-xs leading-relaxed text-amber-400">
            <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">AI is analyzing this document...</p>
              <p className="text-slate-400 mt-0.5">We are running text extraction and extraction engines. This page will refresh once finalized.</p>
            </div>
          </div>
        )}

        {/* Dynamic Detail Fields Block */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-6 border-t border-slate-850">
          <div>
            <label className="block text-[10px] uppercase font-semibold text-slate-500 tracking-wider">
              Notes
            </label>
            {isEditing ? (
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows="3"
                className="mt-2 block w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                placeholder="Enter notes..."
              />
            ) : (
              <p className="text-xs text-slate-300 mt-2 bg-slate-900/40 p-3 rounded-xl border border-slate-850 min-h-[70px] leading-relaxed">
                {doc.notes || 'No notes added for this record.'}
              </p>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[10px] uppercase font-semibold text-slate-500 tracking-wider">
                Tags
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="mt-2 block w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none"
                  placeholder="personal, tags..."
                />
              ) : (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {doc.tags.length === 0 ? (
                    <span className="text-xs text-slate-500 italic">No tags associated.</span>
                  ) : (
                    doc.tags.map((t, idx) => (
                      <span key={idx} className="inline-flex items-center text-[10px] font-medium bg-slate-900 text-indigo-400 px-2 py-0.5 rounded-lg border border-slate-850">
                        <Tag className="h-2.5 w-2.5 mr-1" />
                        {t}
                      </span>
                    ))
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10px] uppercase font-semibold text-slate-500 tracking-wider">
                Expiry / Renewal Date
              </label>
              {isEditing ? (
                <input
                  type="date"
                  value={editExpiry}
                  onChange={(e) => setEditExpiry(e.target.value)}
                  className="mt-2 block w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none"
                />
              ) : (
                <p className="text-xs text-slate-300 mt-2 flex items-center">
                  <Calendar className="h-4 w-4 mr-2 text-indigo-400" />
                  {doc.expiryDate 
                    ? `${new Date(doc.expiryDate).toLocaleDateString()} (${doc.status})` 
                    : 'N/A'
                  }
                </p>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Secure Share Link Manager */}
      {doc.processingStatus === 'completed' && (
        <ShareManager documentId={id} />
      )}

      {/* AI Summary card */}
      <Card className="border-indigo-500/10 glow-indigo">
        <div className="flex items-center space-x-2 text-indigo-400 mb-3.5">
          <Sparkles className="h-5 w-5 animate-pulse" />
          <h3 className="font-display font-extrabold text-base text-slate-100">AI Document Summary</h3>
        </div>
        <p className="text-sm text-slate-300 leading-relaxed font-sans">
          {doc.summary || 'Summary unavailable or document not yet analyzed.'}
        </p>
      </Card>

      {/* Grid of Extracted Data & OCR Block */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Extracted Fields grid */}
        <Card className="border-slate-800">
          <div className="flex items-center space-x-2 text-indigo-400 mb-4">
            <Database className="h-5 w-5" />
            <h3 className="font-display font-extrabold text-base text-slate-100">AI Extracted Parameters</h3>
          </div>
          
          {!hasExtractedData ? (
            <div className="text-center py-8 text-slate-500 text-xs italic">
              No parameters extracted yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Object.entries(doc.extractedData).map(([key, val]) => {
                const meta = doc.fieldMeta?.[key];
                const isVerified = meta?.status === 'verified';
                const needsReview = meta?.status === 'needs_review' || val === null || val === '';
                return (
                  <div key={key} className={`p-3 border rounded-xl ${isVerified ? 'bg-emerald-50/70 border-emerald-200' : needsReview ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-900/60 border-slate-850'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide">{key}</p>
                      <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${isVerified ? 'bg-emerald-200/70 text-emerald-900' : needsReview ? 'bg-amber-200/70 text-amber-900' : 'bg-slate-200/70 text-slate-700'}`}>
                        {isVerified ? 'Verified' : needsReview ? 'Review' : 'Auto'}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-200 mt-1 truncate">
                      {val === null || val === '' ? 'Not detected' : String(val)}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleVerifyField(key, val)}
                      className="mt-2 text-[10px] font-semibold text-[var(--forest)] underline hover:text-[var(--coral)]"
                    >
                      {isVerified ? 'Edit verified value' : 'Verify / correct'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Expandable OCR text block */}
        <Card className="border-slate-800">
          <div className="flex items-center space-x-2 text-indigo-400 mb-4">
            <AlignLeft className="h-5 w-5" />
            <h3 className="font-display font-extrabold text-base text-slate-100">Raw OCR Transcript</h3>
          </div>
          
          {!doc.ocrText ? (
            <div className="text-center py-8 text-slate-500 text-xs italic">
              No transcript extracted.
            </div>
          ) : (
            <div className="relative max-h-56 overflow-y-auto bg-slate-905 border border-slate-850 rounded-xl p-4 font-mono text-[11px] leading-relaxed text-slate-400 whitespace-pre-wrap">
              {doc.ocrText}
            </div>
          )}
        </Card>
      </div>

    </div>
  );
};

export default DocumentDetails;
