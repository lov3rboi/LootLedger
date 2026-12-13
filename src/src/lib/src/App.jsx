
import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [type, setType] = useState('income');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('기타');
  const [date, setDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [memo, setMemo] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } =
      supabase.auth.onAuthStateChange((_event, session) => {
        setSession(session);
      });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadTransactions() {
    if (!session) return;

    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', session.user.id)
      .order('date', { ascending: false });

    if (error) {
      setMessage(error.message);
      return;
    }

    setTransactions(data || []);
  }

  useEffect(() => {
    if (!session) {
      setTransactions([]);
      return;
    }

    loadTransactions();

    const channel = supabase
      .channel('lootledger-transactions')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'transactions',
          filter: `user_id=eq.${session.user.id}`
        },
        () => loadTransactions()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session]);

  async function signIn(e) {
    e.preventDefault();
    setMessage('');

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    setMessage(error ? error.message : '로그인 성공');
  }

  async function signUp() {
    setMessage('');

    const { error } = await supabase.auth.signUp({
      email,
      password
    });

    setMessage(
      error
        ? error.message
        : '가입 요청 완료. 이메일 인증이 필요할 수 있습니다.'
    );
  }

  async function addTransaction(e) {
    e.preventDefault();

    if (!amount || Number(amount) <= 0) {
      setMessage('금액을 올바르게 입력해 주세요.');
      return;
    }

    const { error } = await supabase
      .from('transactions')
      .insert({
        user_id: session.user.id,
        type,
        amount: Number(amount),
        category,
        date,
        memo,
        description: memo
      });

    if (error) {
      setMessage(error.message);
      return;
    }

    setAmount('');
    setMemo('');
    setMessage('거래가 저장되었습니다.');
    loadTransactions();
  }

  async function deleteTransaction(id) {
    if (!confirm('이 거래를 삭제할까요?')) return;

    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', session.user.id);

    if (error) {
      setMessage(error.message);
      return;
    }

    loadTransactions();
    setMessage('거래가 삭제되었습니다.');
  }

  async function editTransaction(item) {
    const newAmount = prompt('변경할 금액을 입력하세요.', item.amount);
    if (newAmount === null) return;

    if (!Number.isSafeInteger(Number(newAmount)) ||
        Number(newAmount) <= 0) {
      setMessage('올바른 정수 금액을 입력하세요.');
      return;
    }

    const { error } = await supabase
      .from('transactions')
      .update({ amount: Number(newAmount) })
      .eq('id', item.id)
      .eq('user_id', session.user.id);

    if (error) {
      setMessage(error.message);
      return;
    }

    loadTransactions();
    setMessage('거래가 수정되었습니다.');
  }

  const income = transactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const expense = transactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const money = value => `${value.toLocaleString('ko-KR')} G`;

  if (loading) return <main>불러오는 중...</main>;

  if (!session) {
    return (
      <main className="login">
        <div className="login-card">
          <h1>LootLedger</h1>
          <p>게임 재화 관리 서비스</p>

          <form onSubmit={signIn}>
            <input
              type="email"
              placeholder="이메일"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
            <input
              type="password"
              placeholder="비밀번호"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
            <button type="submit">로그인</button>
          </form>

          <button className="secondary" onClick={signUp}>
            회원가입
          </button>
          <p>{message}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="app">
      <header>
        <div>
          <h1>LootLedger</h1>
          <p>GAME MONEY TRACKER</p>
        </div>
        <button
          className="secondary"
          onClick={() => supabase.auth.signOut()}
        >
          로그아웃
        </button>
      </header>

      <section className="balance">
        <p>현재 잔액</p>
        <h2>{money(income - expense)}</h2>
      </section>

      <section className="stats">
        <div className="stat">
          <p>총 수입</p>
          <h3 className="positive">+{money(income)}</h3>
        </div>
        <div className="stat">
          <p>총 지출</p>
          <h3 className="negative">-{money(expense)}</h3>
        </div>
      </section>

      <section className="panel">
        <h2>거래 등록</h2>
        <form onSubmit={addTransaction}>
          <div className="switch">
            <button
              type="button"
              className={type === 'income' ? 'selected' : ''}
              onClick={() => setType('income')}
            >
              수입
            </button>
            <button
              type="button"
              className={type === 'expense' ? 'selected' : ''}
              onClick={() => setType('expense')}
            >
              지출
            </button>
          </div>

          <label>금액</label>
          <input
            type="number"
            min="1"
            step="1"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            placeholder="금액 입력"
            required
          />

          <label>카테고리</label>
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
          >
            <option>기타</option>
            <option>퀘스트</option>
            <option>보상</option>
            <option>구매</option>
            <option>현질</option>
            <option>이벤트</option>
          </select>

          <label>날짜</label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            required
          />

          <label>메모</label>
          <input
            value={memo}
            onChange={e => setMemo(e.target.value)}
            placeholder="거래 내용"
          />

          <button type="submit">거래 저장</button>
        </form>
      </section>

      <section className="panel">
        <div className="section-heading">
          <h2>거래 내역</h2>
          <button className="secondary" onClick={loadTransactions}>
            새로고침
          </button>
        </div>

        {transactions.length === 0 && <p>거래 내역이 없습니다.</p>}

        {transactions.map(item => (
          <article className="transaction" key={item.id}>
            <div>
              <strong>{item.memo || item.category || '거래'}</strong>
              <p>{item.date} · {item.category}</p>
            </div>
            <div className="actions">
              <strong className={
                item.type === 'income' ? 'positive' : 'negative'
              }>
                {item.type === 'income' ? '+' : '-'}
                {money(Number(item.amount))}
              </strong>
              <button
                className="small"
                onClick={() => editTransaction(item)}
              >
                수정
              </button>
              <button
                className="small danger"
                onClick={() => deleteTransaction(item.id)}
              >
                삭제
              </button>
            </div>
          </article>
        ))}
      </section>

      {message && <p className="message">{message}</p>}
      <footer>LootLedger · Your Game Economy</footer>
      <Analytics />
      <SpeedInsights />
    </main>
  );
}
