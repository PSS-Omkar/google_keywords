import { Button } from "@/components/ui/button"

function App() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">
          Keyword Generator Frontend
        </h1>
        <p className="text-xl text-gray-600 mb-8">
          React frontend with Vite, TypeScript, and Tailwind CSS
        </p>
        <Button>
          Get Started
        </Button>
      </div>
    </div>
  )
}

export default App
