import { ServiceList } from './services/ServiceList';
import { platformServices } from './services/platformServices';

/** Root of the Studio dashboard. */
export function App() {
  return (
    <main>
      <h1>Baseforge Studio</h1>
      <ServiceList services={platformServices} />
    </main>
  );
}
