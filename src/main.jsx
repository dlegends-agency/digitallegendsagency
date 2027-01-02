import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import NotFound from './NotFound.jsx'

const Admin = lazy(() => import('./admin/Admin.jsx'))
const ServicesHub = lazy(() => import('./services/ServicesHub.jsx'))
const ServicePage = lazy(() => import('./services/ServicePage.jsx'))
const BlogIndex = lazy(() => import('./blog/BlogIndex.jsx'))
const BlogPost = lazy(() => import('./blog/BlogPost.jsx'))
const ResourceIndex = lazy(() => import('./blog/ResourceIndex.jsx'))
const ResourcePage = lazy(() => import('./blog/ResourcePage.jsx'))
const Legal = lazy(() => import('./legal/Legal.jsx'))

const path = window.location.pathname.replace(/\/+$/, '') || '/'
let page = <NotFound />
if (path === '/') page = <App />
else if (path === '/admin') page = <Admin />
else if (path === '/services') page = <ServicesHub />
else if (path.startsWith('/services/')) page = <ServicePage slug={decodeURIComponent(path.slice(10))} />
else if (path === '/blog') page = <BlogIndex />
else if (path.startsWith('/blog/')) page = <BlogPost slug={decodeURIComponent(path.slice(6))} />
else if (path === '/resources') page = <ResourceIndex />
else if (path === '/privacy-policy' || path === '/terms-and-conditions') page = <Legal doc={path.slice(1)} />
else if (path.startsWith('/resources/')) page = <ResourcePage slug={decodeURIComponent(path.slice(11))} />

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Suspense fallback={<div className="min-h-svh bg-ink" />}>{page}</Suspense>
  </StrictMode>,
)
