import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  FolderIcon, 
  Search, 
  Upload, 
  Tag, 
  FileText,
  Calendar,
  Grid,
  List,
  Plus,
  X,
  FileSpreadsheet,
  BadgeAlert,
  Loader2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiUrl } from '../config/api';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const Vault = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [suggestions, setSuggestions] = useState([]);
  const [duplicateNotice, setDuplicateNotice] = useState('');
  
  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // grid, list

  // Upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [docName, setDocName] = useState('');
  const [docCategory, setDocCategory] = useState('Auto-Detect');
  const [docNotes, setDocNotes] = useState('');
  const [docTags, setDocTags] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const categories = [
    'Auto-Detect',
    'Aadhaar',
    'PAN',
    'Passport',
    'Driving Licence',
    'Insurance Policy',
    'Loan Documents',
    'Property Documents',
    'Academic Certificates',
    'Medical Records',
    'Tax Documents'
  ];

  // Retrieve files
  const fetchDocuments = async () => {
    try {
      const res = await axios.get('/api/documents', {
        params: {
          category: selectedCategory === 'Auto-Detect' ? '' : selectedCategory,
          search: searchTerm
        }
      });
      if (res.data.success) {
        setDocuments(res.data.documents);
      }
    } catch (err) {
      console.error('Error fetching vault documents:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, [selectedCategory, searchTerm]);

  // Real-time Server-Sent Events (SSE) push stream replaces 5-second HTTP polling!
  useEffect(() => {
    if (!accessToken) return;
    const source = new EventSource(apiUrl(`/api/system/events/stream?accessToken=${encodeURIComponent(accessToken)}`));
    const handleUpdate = () => fetchDocuments();
    source.addEventListener('document:uploaded', handleUpdate);
    source.addEventListener('document:stage', handleUpdate);
    source.addEventListener('document:processed', handleUpdate);
    source.addEventListener('document:deleted', handleUpdate);
    return () => source.close();
  }, [accessToken]);

  // Prefix Trie instant autocomplete
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get('/api/documents/autocomplete', { params: { q: searchTerm } });
        if (res.data.success) setSuggestions(res.data.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Handle File Input Selection
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setUploadFile(file);
      // Pre-fill file name without extension
      const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
      setDocName(baseName);
    }
  };

  // Submit Upload Form
  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setUploadError('');

    if (!uploadFile) {
      return setUploadError('Please select a file to upload.');
    }

    const formData = new FormData();
    formData.append('file', uploadFile);
    formData.append('name', docName);
    formData.append('category', docCategory);
    formData.append('notes', docNotes);
    formData.append('tags', docTags);

    setUploading(true);
    try {
      const res = await axios.post('/api/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      if (res.data.success) {
        if (res.data.duplicateWarning) {
          setDuplicateNotice(`Duplicate content detected — matches existing "${res.data.duplicateWarning.existingName}".`);
        } else {
          setDuplicateNotice('');
        }
        setShowUploadModal(false);
        // Reset states
        setUploadFile(null);
        setDocName('');
        setDocCategory('Auto-Detect');
        setDocNotes('');
        setDocTags('');
        fetchDocuments();
      }
    } catch (err) {
      setUploadError(err.response?.data?.message || 'Failed to upload document. Limit 10MB JPG/PNG/PDF.');
    } finally {
      setUploading(false);
    }
  };

  const getStatusBadge = (doc) => {
    if (doc.processingStatus !== 'completed') {
      return (
        <span className={`inline-flex items-center space-x-1 text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize
          ${doc.processingStatus === 'pending' || doc.processingStatus === 'processing' 
            ? 'bg-amber-500/10 text-amber-400' 
            : 'bg-red-500/10 text-red-400'
          }
        `}>
          {(doc.processingStatus === 'pending' || doc.processingStatus === 'processing') && (
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
          )}
          <span>{doc.processingStatus}</span>
        </span>
      );
    }

    const statusColors = {
      Active: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/10',
      Expiring: 'bg-amber-500/10 text-amber-400 border border-amber-500/10',
      Expired: 'bg-rose-500/10 text-rose-400 border border-rose-500/10'
    };

    return (
      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusColors[doc.status] || ''}`}>
        {doc.status}
      </span>
    );
  };

  return (
    <div className="space-y-6 sm:space-y-8 relative">
      
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0">
        <div>
          <h1 className="text-3xl font-display font-extrabold text-white tracking-tight">
            Digital Life Vault
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Store, search, and manage your personal documents securely.
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => setShowUploadModal(true)}>
          Upload Document
        </Button>
      </div>

      {duplicateNotice && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center justify-between">
          <span>{duplicateNotice}</span>
          <button onClick={() => setDuplicateNotice('')} className="underline ml-3">Dismiss</button>
        </div>
      )}

      {/* Folders Navigation / Filter Row */}
      <div className="flex overflow-x-auto pb-3 gap-2.5 -mx-4 px-4 scrollbar-thin">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat === 'Auto-Detect' ? '' : cat)}
            className={`
              px-4 py-2.5 rounded-xl font-display font-medium text-xs shrink-0 border transition-all flex items-center space-x-2
              ${(selectedCategory === cat || (cat === 'Auto-Detect' && !selectedCategory))
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-lg shadow-indigo-600/10'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }
            `}
          >
            <FolderIcon className="h-3.5 w-3.5" />
            <span>{cat}</span>
          </button>
        ))}
      </div>

      {/* Control Panel (Search, Layout Switches) */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        
        {/* Search */}
        <div className="relative flex-1 rounded-xl shadow-sm max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="block w-full pl-10 pr-4 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            placeholder="Search documents by name, tags, or notes..."
          />
          {suggestions.length > 0 && (
            <div className="absolute z-20 mt-1 w-full bg-white border border-[var(--line)] rounded-xl shadow-lg overflow-hidden">
              {suggestions.map((s, idx) => (
                <button
                  type="button"
                  key={`${s.label}-${idx}`}
                  onClick={() => { setSearchTerm(s.label); setSuggestions([]); }}
                  className="w-full px-3.5 py-2 text-left text-xs hover:bg-[#eef1eb] flex items-center justify-between"
                >
                  <span className="font-medium text-[var(--ink)]">{s.label}</span>
                  <span className="text-[10px] uppercase text-[var(--muted)]">{s.type}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* View buttons */}
        <div className="flex items-center space-x-2 self-end">
          <button
            onClick={() => setViewMode('grid')}
            className={`p-2 rounded-lg border transition-colors ${viewMode === 'grid' ? 'bg-slate-800 border-slate-700 text-indigo-400' : 'border-slate-850 text-slate-500 hover:text-slate-300'}`}
          >
            <Grid className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`p-2 rounded-lg border transition-colors ${viewMode === 'list' ? 'bg-slate-800 border-slate-700 text-indigo-400' : 'border-slate-850 text-slate-500 hover:text-slate-300'}`}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main vault documents listing */}
      {loading ? (
        <div className="text-center py-20">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-indigo-500" />
          <p className="mt-3 text-slate-400 font-display text-sm">Opening secure folders...</p>
        </div>
      ) : documents.length === 0 ? (
        <Card className="text-center py-16 border-dashed border-slate-800">
          <FileSpreadsheet className="h-12 w-12 text-slate-600 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-slate-200 font-display">No Documents Found</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            {selectedCategory 
              ? `You haven't uploaded any documents in the ${selectedCategory} folder.` 
              : "Your vault is empty. Get started by uploading your first document."
            }
          </p>
          <Button variant="secondary" icon={Upload} className="mt-6" onClick={() => setShowUploadModal(true)}>
            Upload Document
          </Button>
        </Card>
      ) : viewMode === 'grid' ? (
        
        // GRID Layout
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {documents.map((doc) => (
            <Card
              key={doc._id}
              hoverable
              onClick={() => navigate(`/documents/${doc._id}`)}
              className="border-slate-800 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="h-10 w-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
                    <FileText className="h-5 w-5" />
                  </div>
                  {getStatusBadge(doc)}
                </div>

                <h3 className="font-display font-bold text-base text-slate-100 truncate group-hover:text-indigo-400">
                  {doc.name}
                </h3>
                <p className="text-xs text-slate-500 mt-1">{doc.category}</p>
                
                {doc.summary && (
                  <p className="text-xs text-slate-400 line-clamp-2 mt-3 leading-relaxed">
                    {doc.summary}
                  </p>
                )}
              </div>

              {/* Tags & Dates block */}
              <div className="mt-5 pt-4 border-t border-slate-850 flex items-center justify-between text-[10px] text-slate-500">
                <span className="flex items-center">
                  <Calendar className="h-3 w-3 mr-1" />
                  {new Date(doc.uploadDate).toLocaleDateString()}
                </span>

                {doc.tags.length > 0 && (
                  <span className="flex items-center font-medium bg-slate-900 px-2 py-0.5 rounded-lg border border-slate-850 truncate max-w-[120px]">
                    <Tag className="h-2.5 w-2.5 mr-1" />
                    {doc.tags[0]}
                  </span>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (

        // LIST Layout
        <Card className="border-slate-800 p-0 divide-y divide-slate-850">
          {documents.map((doc) => (
            <div
              key={doc._id}
              onClick={() => navigate(`/documents/${doc._id}`)}
              className="p-4 flex items-center justify-between hover:bg-slate-900/15 cursor-pointer transition-colors"
            >
              <div className="flex items-center space-x-4 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-200 truncate pr-4">{doc.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{doc.category} • Uploaded {new Date(doc.uploadDate).toLocaleDateString()}</p>
                </div>
              </div>

              <div className="flex items-center space-x-4">
                {doc.expiryDate && (
                  <span className="hidden md:inline-flex items-center text-xs text-slate-500">
                    <Calendar className="h-3.5 w-3.5 mr-1.5" />
                    Expires {new Date(doc.expiryDate).toLocaleDateString()}
                  </span>
                )}
                {getStatusBadge(doc)}
              </div>
            </div>
          ))}
        </Card>
      )}

      {/* UPLOAD MODAL */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-[#080a12]/80 backdrop-blur-sm">
          <div className="w-full max-w-lg glass-panel rounded-2xl overflow-hidden shadow-2xl animate-fade-in border-slate-800">
            <div className="p-6 border-b border-slate-850 flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-100">Upload to Digital Vault</h3>
              <button 
                onClick={() => setShowUploadModal(false)} 
                className="text-slate-500 hover:text-slate-300 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-6 space-y-5">
              {uploadError && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium">
                  {uploadError}
                </div>
              )}

              {/* File Dropzone */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Document File
                </label>
                <div className="relative border-2 border-dashed border-slate-800 hover:border-indigo-500/30 rounded-2xl p-6 text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    required
                    accept=".jpg,.jpeg,.png,.pdf"
                    onChange={handleFileChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <Upload className="h-8 w-8 text-indigo-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-200">
                    {uploadFile ? uploadFile.name : 'Select or drop a file'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">PDF, JPG, or PNG up to 10MB</p>
                </div>
              </div>

              {/* Fields */}
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Document Name
                  </label>
                  <input
                    type="text"
                    required
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    placeholder="Passport..."
                  />
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Category Type
                  </label>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c} className="bg-white">{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Tags (comma separated)
                </label>
                <input
                  type="text"
                  value={docTags}
                  onChange={(e) => setDocTags(e.target.value)}
                  className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="personal, travel, identity..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Notes
                </label>
                <textarea
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  rows="3"
                  className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="Add additional notes about this record..."
                />
              </div>

              <div className="flex space-x-3 pt-3 border-t border-slate-850">
                <Button variant="secondary" className="flex-1" onClick={() => setShowUploadModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={uploading} className="flex-1">
                  Upload File
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Vault;
