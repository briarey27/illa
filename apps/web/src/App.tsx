import "./app.css";

const screens = ["Today", "All Entries", "Finance", "Settings"];

export function App() {
  return (
    <main className="app-shell">
      <section className="intro">
        <p className="eyebrow">Illa MVP</p>
        <h1>Telegram-first life intake</h1>
        <p>
          Text and voice messages become structured tasks, reminders, expenses,
          notes, lists, and links.
        </p>
      </section>

      <section className="screen-list" aria-label="MVP screens">
        {screens.map((screen) => (
          <article className="screen-card" key={screen}>
            <h2>{screen}</h2>
          </article>
        ))}
      </section>
    </main>
  );
}
