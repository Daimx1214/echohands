import { Link } from 'react-router-dom';
import { Button } from '../components/Button';

export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-black">This page is not here</h1>
      <p className="text-lg text-muted">
        The page you asked for does not exist. The Emergency button above
        still works, and these links will get you back:
      </p>
      <div className="flex flex-wrap gap-3">
        <Link to="/">
          <Button>Home</Button>
        </Link>
        <Link to="/converse">
          <Button variant="secondary">Start a conversation</Button>
        </Link>
      </div>
    </div>
  );
}
