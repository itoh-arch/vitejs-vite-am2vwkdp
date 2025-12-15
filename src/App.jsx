import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Upload, X, FileImage, CloudUpload, Folder, User, Tag, Plus, Trash2, Check, AlertCircle, Link as LinkIcon, Lock, LayoutGrid, List as ListIcon, RefreshCw, ExternalLink, Download, FileText, Table as TableIcon, Grid as GridIcon } from 'lucide-react';

// Firebase Imports
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, addDoc, query, onSnapshot, serverTimestamp } from 'firebase/firestore';

// --- Firebase Configuration & Initialization ---
// 注意: StackBlitzでWeb公開する際は、以下の部分をあなたのFirebase設定に書き換えてください
// const firebaseConfig = { apiKey: "...", ... };
const firebaseConfig = {
  apiKey: "AIzaSyADu4If_eIOAw0zDCcEojVMvIRKaMnYMV4",
  authDomain: "image-collector-4d077.firebaseapp.com",
  projectId: "image-collector-4d077",
  storageBucket: "image-collector-4d077.firebasestorage.app",
  messagingSenderId: "149216816034",
  appId: "1:149216816034:web:b8760f17939d84cffbe0fb"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = "my-image-collector"; 

// --- Utility: JSZip Hook for Admin Download ---
const useJSZip = () => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [jszip, setJszip] = useState(null);

  useEffect(() => {
    if (window.JSZip) {
      setIsLoaded(true);
      setJszip(() => window.JSZip);
      return;
    }
    const script = document.createElement('script');
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    script.async = true;
    script.onload = () => {
      setIsLoaded(true);
      setJszip(() => window.JSZip);
    };
    document.body.appendChild(script);
  }, []);

  return { isLoaded, jszip };
};

const ImageCollectorApp = () => {
  // State: User & Auth
  const [user, setUser] = useState(null);
  
  // State: Upload
  const [files, setFiles] = useState([]);
  const [globalId, setGlobalId] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0); // 0-100
  const [copyFeedback, setCopyFeedback] = useState(false);

  // State: Admin / View
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [uploadedItems, setUploadedItems] = useState([]);
  const [isLoadingUploads, setIsLoadingUploads] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'

  const fileInputRef = useRef(null);
  const { isLoaded: isZipLoaded, jszip: JSZip } = useJSZip();

  // --- Auth & Initial Setup ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Auth Error:", error);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // --- URL Param Handling ---
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlId = params.get('id');
    const adminParam = params.get('admin');
    
    if (urlId) setGlobalId(urlId);
    if (adminParam === 'true') setIsAdminMode(true);
  }, []);

  // --- Data Fetching (Admin Mode) ---
  useEffect(() => {
    if (!user || !isAdminMode) return;

    setIsLoadingUploads(true);
    // Fetch all uploads from Firestore
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'uploads'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      
      // Sort by createdAt desc
      items.sort((a, b) => {
        const tA = a.createdAt?.toMillis() || 0;
        const tB = b.createdAt?.toMillis() || 0;
        return tB - tA;
      });

      setUploadedItems(items);
      setIsLoadingUploads(false);
    }, (error) => {
      console.error("Firestore Error:", error);
      setIsLoadingUploads(false);
    });

    return () => unsubscribe();
  }, [user, isAdminMode]);


  // --- Helper Functions ---

  const imageTypes = [
    { value: 'face', label: '顔写真 (Face)' },
    { value: 'id_card', label: '身分証 (ID Card)' },
    { value: 'document', label: '書類 (Document)' },
    { value: 'other', label: 'その他 (Other)' },
  ];

  // Helper: Compress Image to Base64
  const compressImage = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 800;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          resolve(dataUrl);
        };
        img.onerror = (err) => reject(err);
      };
      reader.onerror = (err) => reject(err);
    });
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return '-';
    const date = timestamp.toMillis ? new Date(timestamp.toMillis()) : new Date();
    return date.toLocaleString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // ファイル名用の日時フォーマッター (yyyymmdd_hhmmss)
  const formatTimestampForFilename = (timestamp) => {
    const date = timestamp?.toMillis ? new Date(timestamp.toMillis()) : (timestamp instanceof Date ? timestamp : new Date());
    
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    
    return `${year}${month}${day}_${hours}${minutes}${seconds}`;
  };

  // --- Event Handlers: File Selection ---
  
  const handleFiles = (newFiles) => {
    const processedFiles = Array.from(newFiles).map((file) => ({
      id: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
      userId: globalId || '',
      imageType: 'face',
      status: 'pending',
    }));
    setFiles((prev) => [...prev, ...processedFiles]);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length > 0) handleFiles(e.dataTransfer.files);
  };

  const updateFileMeta = (id, field, value) => {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, [field]: value } : f));
  };

  const removeFile = (id) => {
    setFiles(prev => {
      const target = prev.find(f => f.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter(f => f.id !== id);
    });
  };

  const applyGlobalId = () => {
    if (!globalId) return;
    setFiles(prev => prev.map(f => ({ ...f, userId: globalId })));
  };

  // --- Action: Upload ---

  const handleUpload = async () => {
    if (!user) {
      alert("認証の初期化中です。少々お待ちください。");
      return;
    }
    
    const incompleteFiles = files.filter(f => !f.userId.trim());
    if (incompleteFiles.length > 0) {
      alert(`${incompleteFiles.length}枚の画像にIDが入力されていません。`);
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    
    let successCount = 0;
    const totalFiles = files.length;

    try {
      const uploadPromises = files.map(async (fileData) => {
        try {
          const safeId = fileData.userId.trim();
          const base64Image = await compressImage(fileData.file);

          await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'uploads'), {
            userId: safeId,
            imageType: fileData.imageType,
            originalName: fileData.file.name,
            imageUrl: base64Image,
            createdAt: serverTimestamp(),
            uploaderUid: user.uid,
          });

          setFiles(prev => prev.map(f => f.id === fileData.id ? { ...f, status: 'success' } : f));
          successCount++;
          setUploadProgress(Math.round((successCount / totalFiles) * 100));

        } catch (err) {
          console.error("Upload failed for file:", fileData.file.name, err);
          setFiles(prev => prev.map(f => f.id === fileData.id ? { ...f, status: 'error' } : f));
        }
      });

      await Promise.all(uploadPromises);
      
      if (successCount === totalFiles) {
        alert("すべての画像が正常に保存されました！");
        setFiles([]); 
        setUploadProgress(0);
      } else {
        alert("一部のファイルの保存に失敗しました。");
      }

    } catch (globalError) {
      console.error("Global Upload Error:", globalError);
      alert("処理中にエラーが発生しました。");
    } finally {
      setIsUploading(false);
    }
  };

  // --- Action: Admin ZIP Download ---
  const handleAdminDownload = async () => {
    if (!JSZip || uploadedItems.length === 0) return;

    setIsZipping(true);
    const zip = new JSZip();

    try {
      // Create folder structure in ZIP
      uploadedItems.forEach((item) => {
        const userId = item.userId || 'unknown';
        const timestampStr = formatTimestampForFilename(item.createdAt);
        
        const ext = 'jpg'; 
        const filename = `${userId}_${item.imageType}_${timestampStr}.${ext}`;
        
        const base64Data = item.imageUrl.split(',')[1];
        if (base64Data) {
          const folder = zip.folder(userId);
          folder.file(filename, base64Data, { base64: true });
        }
      });

      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `image_collector_export_${new Date().toISOString().slice(0,10)}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      alert('すべての画像をダウンロードしました！');

    } catch (error) {
      console.error("ZIP Error:", error);
      alert('ZIP生成に失敗しました。');
    } finally {
      setIsZipping(false);
    }
  };

  // --- Action: CSV Download ---
  const handleCSVDownload = () => {
    if (uploadedItems.length === 0) {
      alert("ダウンロードするデータがありません。");
      return;
    }

    // CSV Header
    const headers = ["日時", "ユーザーID", "画像の種類", "元のファイル名", "システムファイル名"];
    
    // CSV Rows
    const rows = uploadedItems.map(item => {
      const timestamp = item.createdAt?.toMillis ? new Date(item.createdAt.toMillis()) : new Date();
      const dateStr = timestamp.toLocaleString('ja-JP');
      
      const timestampForFile = formatTimestampForFilename(item.createdAt);
      const filename = `${item.userId}_${item.imageType}_${timestampForFile}.jpg`;
      
      return [
        `"${dateStr}"`,
        `"${item.userId || ''}"`,
        `"${item.imageType || ''}"`,
        `"${item.originalName || ''}"`,
        `"${filename}"`
      ].join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const bom = new Uint8Array([0xEF, 0xBB, 0xBF]); // Add BOM for Excel compatibility
    const blob = new Blob([bom, csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `image_list_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- Action: Share Link ---
  const copyShareLink = () => {
    if (!globalId) return alert('IDを入力してください');
    const url = new URL(window.location.href);
    url.searchParams.set('id', globalId);
    url.searchParams.delete('admin');
    const textToCopy = url.toString();
    
    const fallbackCopy = (text) => {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      textArea.style.position = "fixed";
      textArea.style.left = "-9999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        const successful = document.execCommand('copy');
        if (successful) {
          setCopyFeedback(true);
          setTimeout(() => setCopyFeedback(false), 2000);
        } else {
          prompt("以下のURLをコピーしてください:", text);
        }
      } catch (err) {
        prompt("以下のURLをコピーしてください:", text);
      }
      document.body.removeChild(textArea);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy)
        .then(() => {
          setCopyFeedback(true);
          setTimeout(() => setCopyFeedback(false), 2000);
        })
        .catch(() => fallbackCopy(textToCopy));
    } else {
      fallbackCopy(textToCopy);
    }
  };

  // --- Render: Admin Content ---
  const renderAdminContent = () => {
    if (isLoadingUploads) {
      return <div className="p-8 text-center text-gray-500">データを読み込み中...</div>;
    }

    if (uploadedItems.length === 0) {
      return <div className="p-8 text-center text-gray-500">まだアップロードされた画像はありません。</div>;
    }

    // Grid View (Folders)
    if (viewMode === 'grid') {
      const grouped = uploadedItems.reduce((acc, item) => {
        const uid = item.userId || 'unknown';
        if (!acc[uid]) acc[uid] = [];
        acc[uid].push(item);
        return acc;
      }, {});
      const userIds = Object.keys(grouped).sort();

      return (
        <div className="space-y-8 animate-in fade-in duration-500">
          {userIds.map(uid => (
            <div key={uid} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 flex justify-between items-center">
                <h3 className="font-bold text-gray-700 flex items-center">
                  <Folder className="w-5 h-5 mr-2 text-indigo-500" />
                  {uid}
                </h3>
                <span className="text-xs font-mono text-gray-400 bg-white px-2 py-1 rounded border">
                  {grouped[uid].length} files
                </span>
              </div>
              <div className="p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {grouped[uid].map(item => (
                  <div key={item.id} className="group relative aspect-square bg-gray-100 rounded-lg overflow-hidden border border-gray-200">
                    <img src={item.imageUrl} alt={item.originalName} className="w-full h-full object-cover" />
                    <button 
                      onClick={(e) => {
                         e.preventDefault();
                         const w = window.open('about:blank');
                         const image = new Image();
                         image.src = item.imageUrl;
                         setTimeout(function(){ if(w) w.document.write(image.outerHTML); }, 0);
                      }}
                      className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white flex-col gap-2"
                    >
                      <ExternalLink className="w-6 h-6" />
                      <span className="text-xs px-2 text-center mt-1">表示</span>
                      <span className="text-xs px-2 text-center bg-black/30 rounded">{item.imageType}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      );
    }

    // List View (Table)
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden animate-in fade-in duration-500">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">日時</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">ユーザーID</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">種類</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">元ファイル名</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">プレビュー</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {uploadedItems.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatDate(item.createdAt)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {item.userId}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-indigo-100 text-indigo-800">
                      {item.imageType}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {item.originalName}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    <button 
                      onClick={() => {
                         const w = window.open('about:blank');
                         const image = new Image();
                         image.src = item.imageUrl;
                         setTimeout(function(){ if(w) w.document.write(image.outerHTML); }, 0);
                      }}
                      className="text-indigo-600 hover:text-indigo-900 flex items-center"
                    >
                      <FileImage className="w-4 h-4 mr-1" /> 表示
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // --- Main Render ---
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      
      {/* Header */}
      <header className={`text-white shadow-lg sticky top-0 z-50 transition-colors ${isAdminMode ? 'bg-slate-800' : 'bg-indigo-600'}`}>
        <div className="max-w-6xl mx-auto px-4 py-3 flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <CloudUpload className="w-6 h-6" />
            <h1 className="text-xl font-bold">
              {isAdminMode ? 'Image Collector (Admin)' : 'Image Collector'}
            </h1>
          </div>
          
          <div className="flex items-center space-x-4">
            {/* Admin Controls */}
            {isAdminMode && uploadedItems.length > 0 && (
              <div className="flex items-center bg-white/10 rounded-lg p-1 space-x-1">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded transition-colors ${viewMode === 'grid' ? 'bg-white text-slate-800 shadow-sm' : 'text-white/70 hover:text-white'}`}
                  title="グリッド表示"
                >
                  <GridIcon className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded transition-colors ${viewMode === 'list' ? 'bg-white text-slate-800 shadow-sm' : 'text-white/70 hover:text-white'}`}
                  title="リスト表示"
                >
                  <ListIcon className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Admin Toggle */}
            <div className="flex items-center bg-black/20 rounded-full p-1 pl-3">
              <span className="text-xs font-medium mr-2 opacity-80">管理者モード</span>
              <button
                onClick={() => setIsAdminMode(!isAdminMode)}
                className={`w-10 h-6 rounded-full p-1 transition-colors relative ${isAdminMode ? 'bg-green-400' : 'bg-gray-400'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${isAdminMode ? 'translate-x-4' : 'translate-x-0'}`} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">

        {/* --- VIEW: ADMIN DASHBOARD --- */}
        {isAdminMode ? (
          <div>
            <div className="mb-6 flex flex-col sm:flex-row justify-between items-end gap-4">
              <div>
                <h2 className="text-2xl font-bold text-gray-800 mb-2">収集データ管理</h2>
                <p className="text-gray-500 text-sm">
                  アップロードされた画像とアノテーション情報を管理します。
                </p>
              </div>
              
              <div className="flex gap-2">
                <button
                  onClick={handleCSVDownload}
                  disabled={uploadedItems.length === 0}
                  className="flex items-center px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg shadow-sm disabled:opacity-50 transition-colors"
                >
                  <FileText className="w-4 h-4 mr-2" />
                  リスト(CSV)出力
                </button>
                
                <button
                  onClick={handleAdminDownload}
                  disabled={isZipping || !isZipLoaded || uploadedItems.length === 0}
                  className="flex items-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg shadow-sm disabled:opacity-50 transition-colors"
                >
                  {isZipping ? <RefreshCw className="w-4 h-4 animate-spin mr-2"/> : <Download className="w-4 h-4 mr-2"/>}
                  画像(ZIP)保存
                </button>

                <button 
                  onClick={() => window.location.reload()} 
                  className="p-2 text-gray-500 hover:text-indigo-600 bg-white border border-gray-200 rounded-lg shadow-sm transition-colors"
                  title="更新"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
              </div>
            </div>

            {renderAdminContent()}
          </div>
        ) : (
          /* --- VIEW: USER UPLOAD FORM --- */
          <div className="max-w-3xl mx-auto animate-in slide-in-from-bottom-4 duration-500">
            
            {/* ID Input Section */}
            <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
              <h2 className="text-lg font-bold mb-4 flex items-center text-gray-800">
                <User className="w-5 h-5 mr-2 text-indigo-500" />
                ユーザー情報の入力
              </h2>
              
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-600 mb-1">あなたのユーザーID</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={globalId}
                      onChange={(e) => setGlobalId(e.target.value)}
                      placeholder="例: user_001"
                      className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <button
                      onClick={applyGlobalId}
                      className="px-4 py-2 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 text-sm font-medium"
                    >
                      適用
                    </button>
                  </div>
                </div>
                
                {/* Simple Admin Link Helper */}
                <div className="flex items-end">
                   <button
                     onClick={copyShareLink}
                     className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center px-3 py-2 bg-indigo-50 rounded-lg transition-colors"
                   >
                     {copyFeedback ? <Check className="w-3 h-3 mr-1"/> : <LinkIcon className="w-3 h-3 mr-1"/>}
                     {copyFeedback ? 'コピーしました' : 'このIDで招待リンクをコピー'}
                   </button>
                </div>
              </div>
            </div>

            {/* Drop Zone */}
            <div
              className={`relative border-2 border-dashed rounded-2xl p-8 mb-8 text-center transition-all ${
                isDragging 
                  ? 'border-indigo-500 bg-indigo-50 scale-[1.01]' 
                  : 'border-gray-300 bg-white hover:border-gray-400'
              }`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
              onDrop={onDrop}
            >
              <input
                type="file"
                multiple
                ref={fileInputRef}
                onChange={(e) => {
                  if (e.target.files?.length) handleFiles(e.target.files);
                  e.target.value = '';
                }}
                accept="image/*"
                className="hidden"
              />
              
              <div className="flex flex-col items-center justify-center space-y-4">
                <div className="w-16 h-16 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center">
                  <Upload className="w-8 h-8" />
                </div>
                <div>
                  <p className="text-lg font-semibold text-gray-700">
                    ここに画像をドラッグ＆ドロップ
                  </p>
                  <p className="text-sm text-gray-500 mt-1">
                    またはファイルを選択してください
                  </p>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-medium shadow-sm"
                >
                  写真を選択
                </button>
              </div>
            </div>

            {/* File List */}
            {files.length > 0 && (
              <div className="space-y-4 mb-24">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-gray-700">アップロード予定 ({files.length})</h3>
                  <button onClick={() => setFiles([])} className="text-red-500 text-sm hover:underline">全消去</button>
                </div>
                
                {files.map((fileData) => (
                  <div key={fileData.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex gap-4 items-start">
                    <div className="w-20 h-20 flex-shrink-0 bg-gray-100 rounded-lg overflow-hidden relative">
                      <img src={fileData.preview} alt="" className="w-full h-full object-cover" />
                      {fileData.status === 'success' && (
                        <div className="absolute inset-0 bg-green-500/80 flex items-center justify-center text-white">
                          <Check className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    
                    <div className="flex-1 space-y-3">
                      <div className="flex flex-col sm:flex-row gap-3">
                        <div className="flex-1">
                          <label className="text-xs font-bold text-gray-500 block mb-1">ユーザーID</label>
                          <input
                            type="text"
                            value={fileData.userId}
                            onChange={(e) => updateFileMeta(fileData.id, 'userId', e.target.value)}
                            className={`w-full text-sm px-2 py-1 border rounded ${!fileData.userId ? 'border-red-300 bg-red-50' : 'border-gray-300'}`}
                            placeholder="必須"
                            disabled={fileData.status === 'success'}
                          />
                        </div>
                        <div className="flex-1">
                          <label className="text-xs font-bold text-gray-500 block mb-1">画像の種類</label>
                          <select
                            value={fileData.imageType}
                            onChange={(e) => updateFileMeta(fileData.id, 'imageType', e.target.value)}
                            className="w-full text-sm px-2 py-1 border border-gray-300 rounded"
                            disabled={fileData.status === 'success'}
                          >
                            {imageTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="text-xs text-gray-400 font-mono truncate">
                        {fileData.file.name}
                      </div>
                    </div>

                    <button
                      onClick={() => removeFile(fileData.id)}
                      className="text-gray-400 hover:text-red-500 p-1"
                      disabled={fileData.status === 'success'}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Sticky Upload Bar */}
            <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4 shadow-lg z-40">
              <div className="max-w-3xl mx-auto flex items-center justify-between">
                <div className="text-sm text-gray-600">
                   {isUploading 
                     ? `保存中... ${uploadProgress}%` 
                     : `${files.length} ファイル待機中`}
                </div>
                <button
                  onClick={handleUpload}
                  disabled={files.length === 0 || isUploading}
                  className={`px-8 py-3 rounded-xl font-bold text-white shadow-md flex items-center transition-all ${
                    isUploading 
                      ? 'bg-gray-400 cursor-not-allowed' 
                      : 'bg-indigo-600 hover:bg-indigo-700 hover:-translate-y-0.5'
                  }`}
                >
                  {isUploading ? (
                    <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                  ) : (
                    <CloudUpload className="w-5 h-5 mr-2" />
                  )}
                  {isUploading ? '保存中' : 'クラウドへ保存'}
                </button>
              </div>
              {/* Progress Bar */}
              {isUploading && (
                <div className="absolute top-0 left-0 h-1 bg-green-500 transition-all duration-300" style={{ width: `${uploadProgress}%` }}></div>
              )}
            </div>
            
          </div>
        )}

      </main>
    </div>
  );
};

export default ImageCollectorApp;