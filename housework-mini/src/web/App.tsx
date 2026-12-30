// Shell only. Screens 01-30 (document/housework-design) are built page by page.
export default function App() {
  return (
    <div className="hw" style={{ height: '100vh' }}>
      <main className="auth">
        <div className="box">
          <div className="brand" style={{ fontSize: 24 }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#5b4475" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M9 15l2.2 2.2L15.5 13" />
            </svg>
            <span>Housework</span>
          </div>
        </div>
      </main>
    </div>
  );
}
