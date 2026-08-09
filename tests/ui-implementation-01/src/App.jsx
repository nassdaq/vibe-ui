import art from '../package/assets/img-1.svg'

// One element per node in package/layout.json. Ids match the node ids so the
// package can be diffed against the DOM. Copy is verbatim from content.json.
export default function App() {
  return (
    <main id="root_page">
      <section id="sec_hero" className="sec sec-hero">
        <div id="row_hero" className="row row-hero">
          <div id="stk_copy" className="stack stk-copy">
            <p id="t_eyebrow" className="t-eyebrow">Invoicing, unbothered</p>
            <h1 id="t_h1" className="t-h1">Get paid without chasing anyone.</h1>
            <p id="t_lead" className="t-lead">
              Ledgerline writes the reminder, tracks the payment and files the receipt. You keep designing.
            </p>
            <div id="row_cta" className="row row-cta">
              <a id="btn_hero" className="btn btn-hero" href="#">Start free</a>
              <p id="t_note" className="t-note">No card. 14 days.</p>
            </div>
          </div>

          <div id="stk_art" className="stack stk-art">
            <img id="img_art" className="img-art" src={art} alt="Invoice, sent and settled" />
            <div id="card_stat" className="stack card-stat">
              <p id="t_stat" className="t-stat">11 days</p>
              <p id="t_statsub" className="t-statsub">faster payment, median</p>
            </div>
          </div>
        </div>
      </section>

      <section id="sec_props" className="sec sec-props">
        <div id="stk_props" className="stack stk-props">
          <h2 id="t_h2" className="t-h2">Built for people who bill by the project.</h2>

          <div id="stk_prop1" className="stack stk-prop">
            <h3 id="t_p1h" className="t-ph t-p1h">Reminders that don't sound like you wrote them at 1am</h3>
            <p id="t_p1b" className="t-pb">
              Escalating tone, sent on your schedule, paused the moment money lands. Nothing goes out that you would not have signed.
            </p>
          </div>

          <div id="row_props" className="row row-props">
            <div id="stk_prop2" className="stack stk-prop">
              <h3 id="t_p2h" className="t-ph">Retainers that roll themselves</h3>
              <p id="t_p2b" className="t-pb">
                Recurring scope, automatic proration, and a running balance the client can actually read.
              </p>
            </div>
            <div id="stk_prop3" className="stack stk-prop">
              <h3 id="t_p3h" className="t-ph">Books that close in an afternoon</h3>
              <p id="t_p3b" className="t-pb">
                Every receipt matched and categorised, exported the way your accountant already asks for it.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="sec_quote" className="sec sec-quote">
        <div id="row_quote" className="row row-quote">
          <p id="t_quote" className="t-quote">
            "I stopped budgeting a day a month for invoice admin. That day went back into client work — it paid for the tool eleven times over."
          </p>
          <div id="stk_cite" className="stack stk-cite">
            <p id="t_citename" className="t-citename">Ama Serwaa</p>
            <p id="t_citerole" className="t-citerole">Brand designer, Accra</p>
          </div>
        </div>
      </section>

      <section id="sec_close" className="sec sec-close">
        <div id="row_close" className="row row-close">
          <h2 id="t_h2close" className="t-h2close">Send your first invoice tonight.</h2>
          <a id="btn_close" className="btn btn-close" href="#">Start free</a>
        </div>
      </section>
    </main>
  )
}
