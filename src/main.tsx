import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

(window as Window & { __dapurataBooted?: boolean }).__dapurataBooted = true;

createRoot(document.getElementById('root')!).render(<App />);
