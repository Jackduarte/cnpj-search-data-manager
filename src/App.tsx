import React, { useState, useEffect, Component, ReactNode } from 'react';
import { Search, Upload, Building2, MapPin, Filter, Loader2, CheckCircle2, AlertCircle, LogOut, LogIn, Calendar, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, googleProvider, signInWithPopup, signOut } from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { dc } from './dataconnect';
import { executeQuery, queryRef } from '@firebase/data-connect';

// --- Error Handling ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Error Boundary ---
interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: any;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-red-50 p-4">
          <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full border border-red-100">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center text-red-600 mx-auto mb-4">
              <AlertCircle size={32} />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 text-center mb-2">Ops! Algo deu errado.</h1>
            <p className="text-gray-600 text-center mb-6">
              Ocorreu um erro inesperado. Por favor, recarregue a página ou tente novamente mais tarde.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-3 bg-red-600 text-white rounded-xl font-semibold hover:bg-red-700 transition-colors"
            >
              Recarregar Página
            </button>
            {this.state.error && (
              <pre className="mt-4 p-4 bg-gray-100 rounded-lg text-[10px] overflow-auto max-h-32 text-gray-500">
                {this.state.error.message}
              </pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface Company {
  cnpj: string;
  inscricaoEstadual?: string;
  nomeEmpresarial: string;
  nomeFantasia?: string;
  naturezaJuridica?: string;
  tipoLogradouro?: string;
  nomeLogradouro?: string;
  numeroLogradouro?: string;
  complementoLogradouro?: string;
  cep?: string;
  bairro?: string;
  municipio?: string;
  uf?: string;
  situacaoCadastral?: string;
  dataSituacaoCadastral?: string;
  ocorrenciaFiscal?: string;
  regimeApuracao?: string;
  atividadeEconomica?: string;
}

interface ImportHistory {
  date: string;
  status: string;
  count: number;
  filename: string;
  error?: string;
}

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cnpj, setCnpj] = useState('');
  const [filters, setFilters] = useState({
    cep: '',
    nome: '',
    municipio: '',
    uf: '',
  });

  const [results, setResults] = useState<Company[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [stats, setStats] = useState<{ total: number, lastImport: ImportHistory | null }>({ total: 0, lastImport: null });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Listen for last import and stats
  useEffect(() => {
    if (!user) return;
    
    const fetchStats = async () => {
      try {
        const ref = queryRef(dc, 'GetLatestImport');
        const result = await executeQuery<{ importHistories: ImportHistory[] }, void>(ref);
        
        if (result.data?.importHistories && result.data.importHistories.length > 0) {
          const lastImport = result.data.importHistories[0];
          setStats(prev => ({ ...prev, lastImport }));
        }
      } catch (error: any) {
        console.error("Error fetching stats:", error);
        if (error.message?.includes('failed-precondition') || error.message?.includes('not-found')) {
          setMessage({ type: 'error', text: 'Erro de conexão com o Data Connect. Verifique se o serviço está ativo.' });
        }
      }
    };

    fetchStats();
    const interval = setInterval(fetchStats, 30000); // Refresh every 30s
    return () => clearInterval(interval);
  }, [user]);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Erro ao fazer login: ' + err.message });
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setResults([]);
      setCnpj('');
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Erro ao sair: ' + err.message });
    }
  };

  const formatCnpj = (value: string) => {
    const digits = value.replace(/\D/g, '');
    return digits
      .replace(/^(\d{2})(\d)/, '$1.$2')
      .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2')
      .substring(0, 18);
  };

  const handleCnpjChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatCnpj(e.target.value);
    setCnpj(formatted);
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user) return;
    setLoading(true);
    setMessage(null);
    
    try {
      const cleanCnpj = cnpj.replace(/\D/g, '');
      if (cleanCnpj) {
        const ref = queryRef(dc, 'GetCompanyByCnpj', { cnpj: cleanCnpj });
        const result = await executeQuery<{ company: Company }, { cnpj: string }>(ref);
        
        if (result.data?.company) {
          setResults([result.data.company]);
        } else {
          setResults([]);
          setMessage({ type: 'error', text: 'Nenhum resultado encontrado para este CNPJ.' });
        }
      } else {
        const ref = queryRef(dc, 'ListCompanies', { 
          nome: filters.nome || null,
          municipio: filters.municipio || null,
          uf: filters.uf || null,
          limit: 50
        });
        const result = await executeQuery<{ companies: Company[] }, any>(ref);
        
        const data = result.data?.companies || [];
        setResults(data);
        if (data.length === 0) {
          setMessage({ type: 'error', text: 'Nenhum resultado encontrado.' });
        }
      }
    } catch (err: any) {
      console.error('Data Connect Error:', err);
      let errorMsg = 'Erro ao buscar dados no Data Connect.';
      if (err.message?.includes('failed-precondition')) {
        errorMsg = 'Erro de configuração: Verifique se o Data Connect está provisionado corretamente.';
      } else if (err.message?.includes('not-found')) {
        errorMsg = 'Serviço Data Connect não encontrado. Verifique o Service ID e a Região.';
      } else if (err.message?.includes('permission-denied')) {
        errorMsg = 'Acesso negado. Verifique as regras de segurança (@auth).';
      }
      setMessage({ type: 'error', text: errorMsg });
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setUploading(true);
    setMessage(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/import', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Falha ao iniciar importação');
      }

      setMessage({ type: 'success', text: `Importação iniciada! Acompanhe o progresso no histórico.` });
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Erro ao enviar arquivo: ' + err.message });
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA]">
        <Loader2 size={40} className="animate-spin text-emerald-600" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-10 rounded-[2.5rem] shadow-2xl shadow-emerald-900/5 max-w-md w-full border border-gray-100 text-center"
        >
          <div className="w-20 h-20 bg-emerald-600 rounded-3xl flex items-center justify-center text-white shadow-xl shadow-emerald-600/20 mx-auto mb-8">
            <Building2 size={40} />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-3 tracking-tight">Bem-vindo</h1>
          <p className="text-gray-500 mb-10 leading-relaxed">
            Acesse o sistema de busca de CNPJ Pro via Firebase.
          </p>
          <button
            onClick={handleLogin}
            className="w-full py-4 bg-gray-900 text-white rounded-2xl font-bold hover:bg-gray-800 transition-all flex items-center justify-center gap-3 shadow-lg shadow-gray-900/10 active:scale-[0.98]"
          >
            <LogIn size={20} />
            Entrar com Google
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 font-sans selection:bg-emerald-100 selection:text-emerald-900">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-emerald-600/20">
              <Building2 size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">CNPJ Search Pro</h1>
              <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">Firebase Edition</p>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="hidden md:flex items-center gap-8">
              <div className="flex flex-col items-end">
                <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">Total na Base</p>
                <p className="text-lg font-bold text-emerald-600">{stats.total.toLocaleString()}</p>
              </div>
              {stats.lastImport && (
                <div className="flex flex-col items-end">
                  <p className="text-[10px] text-gray-500 font-bold">
                    Última Importação: {(() => {
                      const d = stats.lastImport.date as any;
                      if (d?.toDate) return d.toDate().toLocaleDateString('pt-BR');
                      return new Date(d).toLocaleDateString('pt-BR');
                    })()}
                  </p>
                  <div className="flex items-center gap-1">
                    <p className="text-[10px] text-gray-400">
                      {stats.lastImport.count.toLocaleString()} registros • 
                    </p>
                    <span className={`text-[10px] font-bold ${stats.lastImport.status === 'Erro' ? 'text-red-500' : 'text-emerald-600'}`}>
                      {stats.lastImport.status}
                    </span>
                  </div>
                </div>
              )}
            </div>
            
            <div className="h-8 w-px bg-gray-100 hidden md:block" />

            <div className="flex items-center gap-4">
              <label className="cursor-pointer group">
                <input type="file" className="hidden" accept=".csv,.txt" onChange={handleFileUpload} disabled={uploading} />
                <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all ${
                  uploading ? 'bg-gray-50 border-gray-100 text-gray-400' : 'bg-white border-gray-200 text-gray-700 hover:border-emerald-500 hover:text-emerald-600 shadow-sm'
                }`}>
                  {uploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
                  <span className="text-sm font-semibold">{uploading ? `Processando...` : 'Importar CSV'}</span>
                </div>
              </label>

              <button
                onClick={async () => {
                  setLoading(true);
                  try {
                    const ref = queryRef(dc, 'GetLatestImport');
                    const result = await executeQuery<{ importHistories: ImportHistory[] }, void>(ref);
                    setMessage({ type: 'success', text: 'Conexão com Data Connect estabelecida com sucesso!' });
                  } catch (err: any) {
                    console.error('Test Connection Error:', err);
                    setMessage({ type: 'error', text: `Falha na conexão: ${err.message || 'Erro desconhecido'}` });
                  } finally {
                    setLoading(false);
                  }
                }}
                className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest border border-gray-200 rounded-xl hover:bg-gray-50 transition-all text-gray-500 hover:text-emerald-600 hover:border-emerald-200"
              >
                Testar Conexão
              </button>

              <button
                onClick={handleLogout}
                className="p-2.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                title="Sair"
              >
                <LogOut size={20} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="mb-8 space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <form onSubmit={handleSearch} className="flex-1 relative group">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-emerald-600 transition-colors">
                <Search size={20} />
              </div>
              <input
                type="text"
                placeholder="Pesquisar por CNPJ..."
                className="w-full pl-12 pr-4 py-4 bg-white border border-gray-200 rounded-2xl focus:outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/5 transition-all shadow-sm text-lg"
                value={cnpj}
                onChange={handleCnpjChange}
              />
              <button
                type="submit"
                disabled={loading || !cnpj}
                className="absolute right-3 top-1/2 -translate-y-1/2 px-6 py-2 bg-gray-900 text-white rounded-xl font-semibold hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {loading ? <Loader2 size={20} className="animate-spin" /> : 'Buscar'}
              </button>
            </form>
            
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`px-6 py-4 rounded-2xl border font-semibold flex items-center gap-2 transition-all ${
                showFilters ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Filter size={20} />
              Filtros Avançados
            </button>
          </div>

          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-xl shadow-gray-200/20 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">CEP</label>
                    <input
                      type="text"
                      placeholder="00000-000"
                      className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-emerald-500"
                      value={filters.cep}
                      onChange={(e) => setFilters({ ...filters, cep: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">Nome Empresarial</label>
                    <input
                      type="text"
                      placeholder="Razão Social ou Fantasia"
                      className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-emerald-500"
                      value={filters.nome}
                      onChange={(e) => setFilters({ ...filters, nome: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">Município</label>
                    <input
                      type="text"
                      placeholder="Ex: São Paulo"
                      className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-emerald-500"
                      value={filters.municipio}
                      onChange={(e) => setFilters({ ...filters, municipio: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">UF</label>
                    <input
                      type="text"
                      placeholder="Ex: SP"
                      maxLength={2}
                      className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-emerald-500"
                      value={filters.uf}
                      onChange={(e) => setFilters({ ...filters, uf: e.target.value })}
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      onClick={() => handleSearch()}
                      className="flex-1 py-2 bg-gray-900 text-white rounded-lg font-semibold hover:bg-gray-800 transition-colors"
                    >
                      Aplicar Filtros
                    </button>
                    <button
                      onClick={() => {
                        setFilters({ cep: '', nome: '', municipio: '', uf: '' });
                        setCnpj('');
                      }}
                      className="px-4 py-2 bg-gray-100 text-gray-600 rounded-lg font-semibold hover:bg-gray-200 transition-colors"
                    >
                      Limpar
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {message && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`mb-6 p-4 rounded-xl flex items-center gap-3 ${
                message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-red-50 text-red-700 border border-red-100'
              }`}
            >
              {message.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              <span className="font-medium">{message.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {results.map((company) => (
            <motion.div
              key={company.cnpj}
              layout
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm hover:shadow-xl hover:shadow-gray-200/40 transition-all group"
            >
                  <div className="flex justify-between items-start mb-6">
                <div className="space-y-1">
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">CNPJ: {formatCnpj(company.cnpj)}</p>
                    {company.inscricaoEstadual && (
                      <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">IE: {company.inscricaoEstadual}</p>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-gray-900 leading-tight group-hover:text-emerald-600 transition-colors">
                    {company.nomeEmpresarial}
                  </h3>
                  {company.nomeFantasia && (
                    <p className="text-sm text-gray-500 font-medium italic">"{company.nomeFantasia}"</p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    company.situacaoCadastral === 'ATIVA' ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {company.situacaoCadastral || 'N/A'}
                  </div>
                  {company.dataSituacaoCadastral && (
                    <div className="flex items-center gap-1 text-[10px] text-gray-400 font-bold uppercase tracking-tighter">
                      <Calendar size={10} />
                      {company.dataSituacaoCadastral}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="flex gap-3">
                    <div className="w-8 h-8 bg-gray-50 rounded-lg flex items-center justify-center text-gray-400 shrink-0">
                      <MapPin size={16} />
                    </div>
                    <div className="text-xs text-gray-600">
                      {company.tipoLogradouro} {company.nomeLogradouro}, {company.numeroLogradouro}<br />
                      {company.bairro} - {company.municipio}/{company.uf}<br />
                      CEP: {company.cep}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">Atividade Econômica</p>
                    <p className="text-xs text-gray-600 break-words">{company.atividadeEconomica || 'Não informada'}</p>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        {results.length === 0 && !loading && (
          <div className="text-center py-20">
            <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
              <Search size={40} />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Pronto para pesquisar</h2>
            <p className="text-gray-500 mt-2">Utilize o CNPJ ou os filtros acima para encontrar empresas.</p>
          </div>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
