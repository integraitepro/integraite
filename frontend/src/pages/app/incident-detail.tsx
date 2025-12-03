import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/app-layout'
import { useExecutionLogs } from '@/hooks/useIncidents'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import type { ExecutionLogStep } from '@/services/incidents'
import {
  ArrowLeft, Clock, AlertTriangle, CheckCircle2, Activity, Eye, 
  Server, Terminal, Code, PlayCircle, Pause, CheckSquare,
  Calendar, User, ExternalLink, Download, Share2, Zap,
  Settings, MessageSquare, FileText, GitBranch, Timer,
  BarChart3, TrendingUp, Cpu, Monitor, Layers, ChevronDown, ChevronRight
} from 'lucide-react'

// Define methodology step types
const METHODOLOGY_STEPS = ['OBSERVE', 'UNDERSTAND', 'PLAN', 'ACT', 'VERIFY', 'LEARN'] as const
type MethodologyStep = typeof METHODOLOGY_STEPS[number]

// Interface for grouped steps
interface GroupedStep {
  mainStep: ExecutionLogStep
  completedStep?: ExecutionLogStep  // The "completed" version of the step
  childSteps: ExecutionLogStep[]
}

// Function to group logs by methodology step - merges started/completed entries
function groupLogsByMethodology(logs: ExecutionLogStep[]): GroupedStep[] {
  const groupMap = new Map<string, GroupedStep>()
  const orderedKeys: string[] = []
  let currentMethodologyStep: string | null = null
  
  for (const log of logs) {
    if (METHODOLOGY_STEPS.includes(log.step_type as MethodologyStep)) {
      const stepKey = log.step_type
      currentMethodologyStep = stepKey
      
      if (!groupMap.has(stepKey)) {
        // First time seeing this methodology step (started)
        groupMap.set(stepKey, {
          mainStep: log,
          childSteps: []
        })
        orderedKeys.push(stepKey)
      } else {
        // This is the "completed" version of an existing step - merge the data
        const existingGroup = groupMap.get(stepKey)!
        existingGroup.completedStep = log
        
        // Merge data from completed step into mainStep data
        if (log.data && existingGroup.mainStep.data) {
          existingGroup.mainStep.data = {
            ...existingGroup.mainStep.data,
            ...log.data,
            // Keep the original title if the new one doesn't exist
            title: log.data.title || existingGroup.mainStep.data.title
          }
        }
      }
    } else if (currentMethodologyStep && groupMap.has(currentMethodologyStep)) {
      // This is a child step of the current methodology step
      groupMap.get(currentMethodologyStep)!.childSteps.push(log)
    }
  }
  
  // Return groups in order
  return orderedKeys.map(key => groupMap.get(key)!)
}

export function IncidentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  
  // Track which steps are expanded
  const [expandedSteps, setExpandedSteps] = useState<Set<number>>(new Set())
  
  // Toggle step expansion
  const toggleStep = (stepNumber: number) => {
    setExpandedSteps(prev => {
      const newSet = new Set(prev)
      if (newSet.has(stepNumber)) {
        newSet.delete(stepNumber)
      } else {
        newSet.add(stepNumber)
      }
      return newSet
    })
  }
  
  // Fetch execution logs from API with polling
  const { data: executionLogs, isLoading, error } = useExecutionLogs(id || null)

  // Handle loading and error states
  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[70vh]">
          <div className="text-center">
            <div className="relative mb-6">
              <div className="animate-spin rounded-full h-16 w-16 border-4 border-primary/20 border-t-primary mx-auto"></div>
              <div className="absolute inset-0 rounded-full h-16 w-16 border-4 border-transparent border-r-primary/40 animate-pulse mx-auto"></div>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-foreground">Loading Incident Details</h3>
              <p className="text-muted-foreground">Fetching execution logs and analysis...</p>
              <div className="flex items-center justify-center space-x-1 mt-4">
                <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                <div className="w-2 h-2 bg-primary rounded-full animate-pulse" style={{ animationDelay: '0.2s' }}></div>
                <div className="w-2 h-2 bg-primary rounded-full animate-pulse" style={{ animationDelay: '0.4s' }}></div>
              </div>
            </div>
          </div>
        </div>
      </AppLayout>
    )
  }

  if (error) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[70vh]">
          <div className="text-center max-w-md">
            <div className="relative mb-6">
              <div className="w-20 h-20 bg-red-100 dark:bg-red-900/20 rounded-full flex items-center justify-center mx-auto">
                <AlertTriangle className="h-10 w-10 text-red-600 dark:text-red-400" />
              </div>
              <div className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 rounded-full animate-ping"></div>
            </div>
            <h3 className="text-xl font-bold text-foreground mb-2">Unable to Load Execution Logs</h3>
            <p className="text-muted-foreground mb-6">We encountered an error while fetching the incident execution data. Please try again.</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={() => window.location.reload()} variant="default">
                <AlertTriangle className="mr-2 h-4 w-4" />
                Retry
              </Button>
              <Button onClick={() => navigate('/app/incidents')} variant="outline">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Incidents
              </Button>
            </div>
          </div>
        </div>
      </AppLayout>
    )
  }
  
  if (!executionLogs || !executionLogs.logs || executionLogs.logs.length === 0) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[70vh]">
          <div className="text-center max-w-md">
            <div className="w-20 h-20 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-6">
              <FileText className="h-10 w-10 text-gray-500" />
            </div>
            <h3 className="text-xl font-bold text-foreground mb-2">No Execution Logs Found</h3>
            <p className="text-muted-foreground mb-2">
              {executionLogs?.message || `No execution logs are available for incident ${id}`}
            </p>
            <p className="text-sm text-muted-foreground mb-6">
              The incident may not have started execution yet, or logs are still being generated.
            </p>
            <Button onClick={() => navigate('/app/incidents')} variant="outline">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Incidents
            </Button>
          </div>
        </div>
      </AppLayout>
    )
  }

  const getStepIcon = (stepType: string) => {
    switch (stepType) {
      case 'INCIDENT_RECEIVED': return <AlertTriangle className="h-4 w-4" />
      case 'OBSERVE': return <Eye className="h-4 w-4" />
      case 'UNDERSTAND': return <Cpu className="h-4 w-4" />
      case 'PLAN': return <GitBranch className="h-4 w-4" />
      case 'ACT': return <Zap className="h-4 w-4" />
      case 'VERIFY': return <CheckCircle2 className="h-4 w-4" />
      case 'LEARN': return <TrendingUp className="h-4 w-4" />
      case 'TOOL_CALL': return <Settings className="h-4 w-4" />
      case 'TOOL_RESULT': return <CheckSquare className="h-4 w-4" />
      case 'AGENT_RESPONSE': return <MessageSquare className="h-4 w-4" />
      case 'INCIDENT_COMPLETED': return <CheckCircle2 className="h-4 w-4" />
      default: return <Activity className="h-4 w-4" />
    }
  }

  const getStepTypeColor = (stepType: string) => {
    switch (stepType) {
      case 'INCIDENT_RECEIVED': return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400'
      case 'OBSERVE': return 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-900/20 dark:text-cyan-400'
      case 'UNDERSTAND': return 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-900/20 dark:text-indigo-400'
      case 'PLAN': return 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-900/20 dark:text-violet-400'
      case 'ACT': return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400'
      case 'VERIFY': return 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-900/20 dark:text-teal-400'
      case 'LEARN': return 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-900/20 dark:text-rose-400'
      case 'TOOL_CALL': return 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/20 dark:text-purple-400'
      case 'TOOL_RESULT': return 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/20 dark:text-green-400'
      case 'AGENT_RESPONSE': return 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/20 dark:text-orange-400'
      case 'INCIDENT_COMPLETED': return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400'
      default: return 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-900/20 dark:text-gray-400'
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/20 dark:text-green-400'
      case 'IN_PROGRESS': return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400'
      case 'FAILED': return 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/20 dark:text-red-400'
      default: return 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-900/20 dark:text-gray-400'
    }
  }

  const formatTimestamp = (timestamp: string) => {
    return new Date(timestamp).toLocaleTimeString()
  }

  const formatDuration = (seconds: number) => {
    if (seconds < 60) return `${seconds.toFixed(1)}s`
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.floor(seconds % 60)
    return `${minutes}m ${remainingSeconds}s`
  }

  const renderLogData = (step: ExecutionLogStep) => {
    const { data } = step
    
    // Function to format text with **bold** markdown-style formatting
    const formatText = (text: string) => {
      if (!text) return text
      
      const parts = text.split(/(\*\*.*?\*\*)/)
      return parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          const boldText = part.slice(2, -2)
          return <strong key={index}>{boldText}</strong>
        }
        return part
      })
    }
    
    if (step.step_type === 'TOOL_CALL') {
      return (
        <div className="mt-4 p-4 bg-gradient-to-r from-purple-50 to-purple-100 dark:from-purple-900/20 dark:to-purple-800/20 rounded-xl border border-purple-200 dark:border-purple-700">
          <div className="flex items-center space-x-2 mb-3">
            <div className="p-1.5 bg-purple-200 dark:bg-purple-700 rounded-lg">
              <Code className="h-4 w-4 text-purple-700 dark:text-purple-300" />
            </div>
            <span className="font-semibold text-purple-900 dark:text-purple-100">Tool Execution: {data.tool_name}</span>
          </div>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium text-purple-800 dark:text-purple-200 mb-2">Parameters:</div>
              <pre className="text-xs bg-white dark:bg-gray-900 p-3 rounded-lg border border-purple-200 dark:border-purple-700 overflow-auto max-h-40">
                {JSON.stringify(data.arguments, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )
    }
    
    if (step.step_type === 'TOOL_RESULT') {
      return (
        <div className="mt-4 p-4 bg-gradient-to-r from-green-50 to-green-100 dark:from-green-900/20 dark:to-green-800/20 rounded-xl border border-green-200 dark:border-green-700">
          <div className="flex items-center space-x-2 mb-3">
            <div className="p-1.5 bg-green-200 dark:bg-green-700 rounded-lg">
              <Terminal className="h-4 w-4 text-green-700 dark:text-green-300" />
            </div>
            <span className="font-semibold text-green-900 dark:text-green-100">Result: {data.tool_name}</span>
          </div>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium text-green-800 dark:text-green-200 mb-2">Output:</div>
              <pre className="text-xs bg-white dark:bg-gray-900 p-3 rounded-lg border border-green-200 dark:border-green-700 max-h-48 overflow-auto font-mono">
                {data.result}
              </pre>
            </div>
          </div>
        </div>
      )
    }
    
    if (step.step_type === 'AGENT_RESPONSE') {
      return (
        <div className="mt-4 p-4 bg-gradient-to-r from-orange-50 to-orange-100 dark:from-orange-900/20 dark:to-orange-800/20 rounded-xl border border-orange-200 dark:border-orange-700">
          <div className="flex items-center space-x-2 mb-3">
            <div className="p-1.5 bg-orange-200 dark:bg-orange-700 rounded-lg">
              <MessageSquare className="h-4 w-4 text-orange-700 dark:text-orange-300" />
            </div>
            <span className="font-semibold text-orange-900 dark:text-orange-100">Agent Analysis</span>
          </div>
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <div className="text-sm text-orange-900 dark:text-orange-100 whitespace-pre-wrap leading-relaxed">
              {formatText(data.message)}
            </div>
          </div>
        </div>
      )
    }
    
    if (step.step_type === 'INCIDENT_RECEIVED') {
      return (
        <div className="mt-4 p-4 bg-gradient-to-r from-blue-50 to-blue-100 dark:from-blue-900/20 dark:to-blue-800/20 rounded-xl border border-blue-200 dark:border-blue-700">
          <div className="flex items-center space-x-2 mb-3">
            <div className="p-1.5 bg-blue-200 dark:bg-blue-700 rounded-lg">
              <AlertTriangle className="h-4 w-4 text-blue-700 dark:text-blue-300" />
            </div>
            <span className="font-semibold text-blue-900 dark:text-blue-100">Incident Received</span>
          </div>
          <div className="space-y-2 text-sm text-blue-900 dark:text-blue-100">
            <div><strong>Description:</strong> {formatText(data.incident_description)}</div>
            <div><strong>Status:</strong> <Badge variant="outline" className="ml-1">{data.status}</Badge></div>
          </div>
        </div>
      )
    }
    
    if (step.step_type === 'INCIDENT_COMPLETED') {
      return (
        <div className="mt-4 p-4 bg-gradient-to-r from-emerald-50 to-emerald-100 dark:from-emerald-900/20 dark:to-emerald-800/20 rounded-xl border border-emerald-200 dark:border-emerald-700">
          <div className="flex items-center space-x-2 mb-3">
            <div className="p-1.5 bg-emerald-200 dark:bg-emerald-700 rounded-lg">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
            </div>
            <span className="font-semibold text-emerald-900 dark:text-emerald-100">Execution Completed</span>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm text-emerald-900 dark:text-emerald-100">
            <div><strong>Status:</strong> {data.status}</div>
            <div><strong>Total Steps:</strong> {data.total_steps}</div>
            <div><strong>Duration:</strong> {formatDuration(data.duration_seconds)}</div>
            <div className="col-span-2"><strong>Summary:</strong> {formatText(data.summary)}</div>
          </div>
        </div>
      )
    }

    // OBSERVE step - What was observed and what tools were used
    if (step.step_type === 'OBSERVE') {
      return (
        <div className="mt-4 space-y-4">
          <div className="p-4 bg-gradient-to-r from-cyan-50 to-cyan-100 dark:from-cyan-900/20 dark:to-cyan-800/20 rounded-xl border border-cyan-200 dark:border-cyan-700">
            <div className="flex items-center space-x-2 mb-4">
              <div className="p-1.5 bg-cyan-200 dark:bg-cyan-700 rounded-lg">
                <Eye className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
              </div>
              <span className="font-semibold text-cyan-900 dark:text-cyan-100">{data.title || 'Observing System State'}</span>
            </div>
            
            <p className="text-sm text-cyan-800 dark:text-cyan-200 mb-4">{data.description}</p>
            
            {/* What was observed */}
            {data.what_observed && (
              <div className="space-y-3">
                <h4 className="font-semibold text-cyan-900 dark:text-cyan-100 flex items-center">
                  <span className="w-2 h-2 bg-cyan-500 rounded-full mr-2"></span>
                  What Was Observed
                </h4>
                
                {data.what_observed.incident_details && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-cyan-200 dark:border-cyan-700">
                    <div className="text-xs font-medium text-cyan-700 dark:text-cyan-300 mb-2">Incident Details</div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-cyan-900 dark:text-cyan-100">
                      <div><strong>Number:</strong> {data.what_observed.incident_details.number}</div>
                      <div><strong>Priority:</strong> {data.what_observed.incident_details.priority}</div>
                      <div className="col-span-2"><strong>Description:</strong> {data.what_observed.incident_details.description}</div>
                    </div>
                  </div>
                )}
                
                {data.what_observed.target_system && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-cyan-200 dark:border-cyan-700">
                    <div className="text-xs font-medium text-cyan-700 dark:text-cyan-300 mb-2">Target System</div>
                    <div className="grid grid-cols-3 gap-2 text-xs text-cyan-900 dark:text-cyan-100">
                      <div><strong>IP:</strong> {data.what_observed.target_system.ip_address}</div>
                      <div><strong>Host:</strong> {data.what_observed.target_system.hostname}</div>
                      <div><strong>Env:</strong> {data.what_observed.target_system.environment}</div>
                    </div>
                  </div>
                )}
                
                {data.what_observed.initial_metrics && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-cyan-200 dark:border-cyan-700">
                    <div className="text-xs font-medium text-cyan-700 dark:text-cyan-300 mb-2">Initial Metrics</div>
                    <div className="grid grid-cols-4 gap-2 text-xs text-cyan-900 dark:text-cyan-100">
                      <div><strong>CPU:</strong> {data.what_observed.initial_metrics.cpu_usage}</div>
                      <div><strong>Memory:</strong> {data.what_observed.initial_metrics.memory_usage}</div>
                      <div><strong>Disk:</strong> {data.what_observed.initial_metrics.disk_usage}</div>
                      <div><strong>Latency:</strong> {data.what_observed.initial_metrics.network_latency}</div>
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* Tools used to observe */}
            {data.tools_used && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-cyan-900 dark:text-cyan-100 flex items-center">
                  <span className="w-2 h-2 bg-cyan-500 rounded-full mr-2"></span>
                  Tools Used
                </h4>
                <div className="space-y-2">
                  {data.tools_used.map((tool: any, i: number) => (
                    <div key={i} className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-cyan-200 dark:border-cyan-700">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-sm text-cyan-900 dark:text-cyan-100">{tool.tool}</span>
                        <Badge variant="outline" className="text-xs bg-cyan-100 text-cyan-800">{tool.purpose}</Badge>
                      </div>
                      <p className="text-xs text-cyan-700 dark:text-cyan-300 mt-1">{tool.output}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Observations summary */}
            {data.observations_summary && (
              <div className="mt-4">
                <h4 className="font-semibold text-cyan-900 dark:text-cyan-100 flex items-center mb-2">
                  <span className="w-2 h-2 bg-cyan-500 rounded-full mr-2"></span>
                  Summary
                </h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-cyan-800 dark:text-cyan-200">
                  {data.observations_summary.map((obs: string, i: number) => (
                    <li key={i}>{obs}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )
    }

    // UNDERSTAND step - What was understood and how
    if (step.step_type === 'UNDERSTAND') {
      return (
        <div className="mt-4 space-y-4">
          <div className="p-4 bg-gradient-to-r from-indigo-50 to-indigo-100 dark:from-indigo-900/20 dark:to-indigo-800/20 rounded-xl border border-indigo-200 dark:border-indigo-700">
            <div className="flex items-center space-x-2 mb-4">
              <div className="p-1.5 bg-indigo-200 dark:bg-indigo-700 rounded-lg">
                <Cpu className="h-4 w-4 text-indigo-700 dark:text-indigo-300" />
              </div>
              <span className="font-semibold text-indigo-900 dark:text-indigo-100">{data.title || 'Understanding the Problem'}</span>
            </div>
            
            <p className="text-sm text-indigo-800 dark:text-indigo-200 mb-4">{data.description}</p>
            
            {/* What the agent understood */}
            {data.what_understood && (
              <div className="space-y-3">
                <h4 className="font-semibold text-indigo-900 dark:text-indigo-100 flex items-center">
                  <span className="w-2 h-2 bg-indigo-500 rounded-full mr-2"></span>
                  What Was Understood
                </h4>
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-indigo-200 dark:border-indigo-700">
                  <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-2">Root Cause Hypothesis</div>
                  <p className="text-sm text-indigo-900 dark:text-indigo-100">{data.what_understood.root_cause_hypothesis}</p>
                </div>
                
                {data.what_understood.affected_components && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-indigo-200 dark:border-indigo-700">
                    <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-2">Affected Components</div>
                    <div className="flex flex-wrap gap-2">
                      {data.what_understood.affected_components.map((comp: string, i: number) => (
                        <Badge key={i} variant="outline" className="bg-indigo-100 text-indigo-800">{comp}</Badge>
                      ))}
                    </div>
                  </div>
                )}
                
                {data.what_understood.impact_assessment && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-indigo-200 dark:border-indigo-700">
                    <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-2">Impact Assessment</div>
                    <div className="grid grid-cols-3 gap-2 text-xs text-indigo-900 dark:text-indigo-100">
                      <div><strong>Severity:</strong> {data.what_understood.impact_assessment.severity}</div>
                      <div><strong>Users:</strong> {data.what_understood.impact_assessment.affected_users}</div>
                      <div><strong>Business:</strong> {data.what_understood.impact_assessment.business_impact}</div>
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* How it understood */}
            {data.how_understood && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-indigo-900 dark:text-indigo-100 flex items-center">
                  <span className="w-2 h-2 bg-indigo-500 rounded-full mr-2"></span>
                  How It Was Understood
                </h4>
                
                {data.how_understood.analysis_methods && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-indigo-200 dark:border-indigo-700">
                    <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-2">Analysis Methods</div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-indigo-900 dark:text-indigo-100">
                      {data.how_understood.analysis_methods.map((method: string, i: number) => (
                        <li key={i}>{method}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                {data.how_understood.llm_reasoning && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-indigo-200 dark:border-indigo-700">
                    <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-2">AI Reasoning</div>
                    <p className="text-sm text-indigo-900 dark:text-indigo-100 italic">"{data.how_understood.llm_reasoning}"</p>
                    <div className="mt-2 text-xs text-indigo-600 dark:text-indigo-400">
                      Confidence: {data.how_understood.confidence_level}
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* Key insights */}
            {data.key_insights && (
              <div className="mt-4">
                <h4 className="font-semibold text-indigo-900 dark:text-indigo-100 flex items-center mb-2">
                  <span className="w-2 h-2 bg-indigo-500 rounded-full mr-2"></span>
                  Key Insights
                </h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-indigo-800 dark:text-indigo-200">
                  {data.key_insights.map((insight: string, i: number) => (
                    <li key={i}>{insight}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )
    }

    // PLAN step - What was planned and why
    if (step.step_type === 'PLAN') {
      return (
        <div className="mt-4 space-y-4">
          <div className="p-4 bg-gradient-to-r from-violet-50 to-violet-100 dark:from-violet-900/20 dark:to-violet-800/20 rounded-xl border border-violet-200 dark:border-violet-700">
            <div className="flex items-center space-x-2 mb-4">
              <div className="p-1.5 bg-violet-200 dark:bg-violet-700 rounded-lg">
                <GitBranch className="h-4 w-4 text-violet-700 dark:text-violet-300" />
              </div>
              <span className="font-semibold text-violet-900 dark:text-violet-100">{data.title || 'Planning Remediation'}</span>
            </div>
            
            <p className="text-sm text-violet-800 dark:text-violet-200 mb-4">{data.description}</p>
            
            {/* What was planned */}
            {data.what_planned && (
              <div className="space-y-3">
                <h4 className="font-semibold text-violet-900 dark:text-violet-100 flex items-center">
                  <span className="w-2 h-2 bg-violet-500 rounded-full mr-2"></span>
                  What Was Planned
                </h4>
                
                {data.what_planned.remediation_steps && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-violet-200 dark:border-violet-700">
                    <div className="text-xs font-medium text-violet-700 dark:text-violet-300 mb-2">Remediation Steps</div>
                    <div className="space-y-2">
                      {data.what_planned.remediation_steps.map((step: any, i: number) => (
                        <div key={i} className="flex items-start space-x-3 p-2 bg-violet-50 dark:bg-violet-900/20 rounded">
                          <div className="w-6 h-6 rounded-full bg-violet-200 dark:bg-violet-700 flex items-center justify-center text-xs font-bold text-violet-700 dark:text-violet-300">
                            {step.step}
                          </div>
                          <div className="flex-1">
                            <div className="font-medium text-sm text-violet-900 dark:text-violet-100">{step.action}</div>
                            <code className="text-xs bg-violet-100 dark:bg-violet-800 px-2 py-0.5 rounded">{step.command}</code>
                            <div className="text-xs text-violet-600 dark:text-violet-400 mt-1">{step.expected_outcome}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-violet-200 dark:border-violet-700">
                    <div className="text-xs font-medium text-violet-700 dark:text-violet-300">Est. Duration</div>
                    <div className="text-sm font-semibold text-violet-900 dark:text-violet-100">{data.what_planned.estimated_duration}</div>
                  </div>
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-violet-200 dark:border-violet-700">
                    <div className="text-xs font-medium text-violet-700 dark:text-violet-300">Risk Level</div>
                    <div className="text-sm font-semibold text-violet-900 dark:text-violet-100">{data.what_planned.risk_level}</div>
                  </div>
                </div>
              </div>
            )}
            
            {/* Why it was planned this way */}
            {data.why_planned && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-violet-900 dark:text-violet-100 flex items-center">
                  <span className="w-2 h-2 bg-violet-500 rounded-full mr-2"></span>
                  Why This Plan
                </h4>
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-violet-200 dark:border-violet-700">
                  <div className="text-xs font-medium text-violet-700 dark:text-violet-300 mb-2">Reasoning</div>
                  <p className="text-sm text-violet-900 dark:text-violet-100">{data.why_planned.reasoning}</p>
                </div>
                
                {data.why_planned.best_practices_applied && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-violet-200 dark:border-violet-700">
                    <div className="text-xs font-medium text-violet-700 dark:text-violet-300 mb-2">Best Practices Applied</div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-violet-900 dark:text-violet-100">
                      {data.why_planned.best_practices_applied.map((practice: string, i: number) => (
                        <li key={i}>{practice}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-violet-200 dark:border-violet-700">
                  <div className="text-xs font-medium text-violet-700 dark:text-violet-300 mb-2">Rollback Strategy</div>
                  <p className="text-sm text-violet-900 dark:text-violet-100">{data.why_planned.rollback_strategy}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )
    }

    // ACT step - What was acted on, how, and results
    if (step.step_type === 'ACT') {
      return (
        <div className="mt-4 space-y-4">
          <div className="p-4 bg-gradient-to-r from-amber-50 to-amber-100 dark:from-amber-900/20 dark:to-amber-800/20 rounded-xl border border-amber-200 dark:border-amber-700">
            <div className="flex items-center space-x-2 mb-4">
              <div className="p-1.5 bg-amber-200 dark:bg-amber-700 rounded-lg">
                <Zap className="h-4 w-4 text-amber-700 dark:text-amber-300" />
              </div>
              <span className="font-semibold text-amber-900 dark:text-amber-100">{data.title || 'Executing Remediation'}</span>
            </div>
            
            <p className="text-sm text-amber-800 dark:text-amber-200 mb-4">{data.description}</p>
            
            {/* What actions were taken */}
            {data.what_acted && (
              <div className="space-y-3">
                <h4 className="font-semibold text-amber-900 dark:text-amber-100 flex items-center">
                  <span className="w-2 h-2 bg-amber-500 rounded-full mr-2"></span>
                  What Actions Were Taken
                </h4>
                
                {data.what_acted.actions_executed && (
                  <div className="space-y-2">
                    {data.what_acted.actions_executed.map((action: any, i: number) => (
                      <div key={i} className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-amber-200 dark:border-amber-700">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-sm text-amber-900 dark:text-amber-100">{action.action}</span>
                          <Badge variant="outline" className={action.status === 'Success' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}>
                            {action.status}
                          </Badge>
                        </div>
                        {action.command && <code className="text-xs bg-amber-100 dark:bg-amber-800 px-2 py-0.5 rounded">{action.command}</code>}
                        <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">{action.details}</p>
                      </div>
                    ))}
                  </div>
                )}
                
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white dark:bg-gray-900 p-2 rounded-lg border border-amber-200 dark:border-amber-700">
                    <div className="text-lg font-bold text-amber-900 dark:text-amber-100">{data.what_acted.total_commands}</div>
                    <div className="text-xs text-amber-600 dark:text-amber-400">Total</div>
                  </div>
                  <div className="bg-white dark:bg-gray-900 p-2 rounded-lg border border-green-200 dark:border-green-700">
                    <div className="text-lg font-bold text-green-600 dark:text-green-400">{data.what_acted.successful_commands}</div>
                    <div className="text-xs text-green-600 dark:text-green-400">Success</div>
                  </div>
                  <div className="bg-white dark:bg-gray-900 p-2 rounded-lg border border-red-200 dark:border-red-700">
                    <div className="text-lg font-bold text-red-600 dark:text-red-400">{data.what_acted.failed_commands}</div>
                    <div className="text-xs text-red-600 dark:text-red-400">Failed</div>
                  </div>
                </div>
              </div>
            )}
            
            {/* How it acted */}
            {data.how_acted && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-amber-900 dark:text-amber-100 flex items-center">
                  <span className="w-2 h-2 bg-amber-500 rounded-full mr-2"></span>
                  How It Acted
                </h4>
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-amber-200 dark:border-amber-700">
                  <div className="text-xs font-medium text-amber-700 dark:text-amber-300 mb-2">Execution Method</div>
                  <p className="text-sm text-amber-900 dark:text-amber-100">{data.how_acted.execution_method}</p>
                </div>
                
                {data.how_acted.tools_used && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-amber-200 dark:border-amber-700">
                    <div className="text-xs font-medium text-amber-700 dark:text-amber-300 mb-2">Tools Used</div>
                    <div className="flex flex-wrap gap-2">
                      {data.how_acted.tools_used.map((tool: any, i: number) => (
                        <Badge key={i} variant="outline" className="bg-amber-100 text-amber-800">
                          {tool.tool}: {tool.purpose}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* Results of acting */}
            {data.action_results && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-amber-900 dark:text-amber-100 flex items-center">
                  <span className="w-2 h-2 bg-amber-500 rounded-full mr-2"></span>
                  Action Results
                </h4>
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-amber-200 dark:border-amber-700">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-xs text-amber-600 dark:text-amber-400">Before:</span>
                      <span className="ml-2 text-red-600">{data.action_results.service_state_before}</span>
                    </div>
                    <div>
                      <span className="text-xs text-amber-600 dark:text-amber-400">After:</span>
                      <span className="ml-2 text-green-600">{data.action_results.service_state_after}</span>
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Execution time: {data.action_results.execution_time}
                  </div>
                </div>
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-amber-200 dark:border-amber-700">
                  <div className="text-xs font-medium text-amber-700 dark:text-amber-300 mb-2">Execution Summary</div>
                  <p className="text-sm text-amber-900 dark:text-amber-100">{data.action_results.execution_summary}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )
    }

    // VERIFY step - What was verified, how, and results
    if (step.step_type === 'VERIFY') {
      return (
        <div className="mt-4 space-y-4">
          <div className="p-4 bg-gradient-to-r from-teal-50 to-teal-100 dark:from-teal-900/20 dark:to-teal-800/20 rounded-xl border border-teal-200 dark:border-teal-700">
            <div className="flex items-center space-x-2 mb-4">
              <div className="p-1.5 bg-teal-200 dark:bg-teal-700 rounded-lg">
                <CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-teal-300" />
              </div>
              <span className="font-semibold text-teal-900 dark:text-teal-100">{data.title || 'Verifying Resolution'}</span>
            </div>
            
            <p className="text-sm text-teal-800 dark:text-teal-200 mb-4">{data.description}</p>
            
            {/* What was verified */}
            {data.what_verified && data.what_verified.verification_checks && (
              <div className="space-y-3">
                <h4 className="font-semibold text-teal-900 dark:text-teal-100 flex items-center">
                  <span className="w-2 h-2 bg-teal-500 rounded-full mr-2"></span>
                  What Was Verified
                </h4>
                
                <div className="space-y-2">
                  {data.what_verified.verification_checks.map((check: any, i: number) => (
                    <div key={i} className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-teal-200 dark:border-teal-700">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium text-sm text-teal-900 dark:text-teal-100">{check.check}</span>
                        <Badge variant="outline" className={check.result === 'PASSED' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}>
                          {check.result}
                        </Badge>
                      </div>
                      <code className="text-xs bg-teal-100 dark:bg-teal-800 px-2 py-0.5 rounded">{check.method}</code>
                      <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
                        <div><span className="text-teal-600 dark:text-teal-400">Expected:</span> {check.expected}</div>
                        <div><span className="text-teal-600 dark:text-teal-400">Actual:</span> {check.actual}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* How it verified */}
            {data.how_verified && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-teal-900 dark:text-teal-100 flex items-center">
                  <span className="w-2 h-2 bg-teal-500 rounded-full mr-2"></span>
                  How It Was Verified
                </h4>
                
                <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-teal-200 dark:border-teal-700">
                  <div className="text-xs font-medium text-teal-700 dark:text-teal-300 mb-2">Verification Approach</div>
                  <p className="text-sm text-teal-900 dark:text-teal-100">{data.how_verified.verification_approach}</p>
                </div>
                
                {data.how_verified.tools_used && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-teal-200 dark:border-teal-700">
                    <div className="text-xs font-medium text-teal-700 dark:text-teal-300 mb-2">Tools Used</div>
                    <div className="grid grid-cols-2 gap-2">
                      {data.how_verified.tools_used.map((tool: any, i: number) => (
                        <div key={i} className="text-xs text-teal-900 dark:text-teal-100">
                          <strong>{tool.tool}:</strong> {tool.purpose}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* Verification results */}
            {data.verification_results && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-teal-900 dark:text-teal-100 flex items-center">
                  <span className="w-2 h-2 bg-teal-500 rounded-full mr-2"></span>
                  Verification Results
                </h4>
                
                <div className="bg-white dark:bg-gray-900 p-4 rounded-lg border border-teal-200 dark:border-teal-700">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-lg font-bold text-teal-900 dark:text-teal-100">Overall Status</span>
                    <Badge className={data.verification_results.overall_status === 'SUCCESS' ? 'bg-green-500' : 'bg-red-500'}>
                      {data.verification_results.overall_status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-4 gap-3 text-center">
                    <div>
                      <div className="text-2xl font-bold text-green-600">{data.verification_results.checks_passed}</div>
                      <div className="text-xs text-teal-600">Passed</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-red-600">{data.verification_results.checks_failed}</div>
                      <div className="text-xs text-teal-600">Failed</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-teal-600">{data.verification_results.confidence_score}%</div>
                      <div className="text-xs text-teal-600">Confidence</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-teal-600">{data.verification_results.service_health}</div>
                      <div className="text-xs text-teal-600">Health</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )
    }

    // LEARN step - What was learned and how
    if (step.step_type === 'LEARN') {
      return (
        <div className="mt-4 space-y-4">
          <div className="p-4 bg-gradient-to-r from-rose-50 to-rose-100 dark:from-rose-900/20 dark:to-rose-800/20 rounded-xl border border-rose-200 dark:border-rose-700">
            <div className="flex items-center space-x-2 mb-4">
              <div className="p-1.5 bg-rose-200 dark:bg-rose-700 rounded-lg">
                <TrendingUp className="h-4 w-4 text-rose-700 dark:text-rose-300" />
              </div>
              <span className="font-semibold text-rose-900 dark:text-rose-100">{data.title || 'Learning from Resolution'}</span>
            </div>
            
            <p className="text-sm text-rose-800 dark:text-rose-200 mb-4">{data.description}</p>
            
            {/* What was learned */}
            {data.what_learned && (
              <div className="space-y-3">
                <h4 className="font-semibold text-rose-900 dark:text-rose-100 flex items-center">
                  <span className="w-2 h-2 bg-rose-500 rounded-full mr-2"></span>
                  What Was Learned
                </h4>
                
                {data.what_learned.incident_summary && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300 mb-2">Incident Summary</div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-rose-900 dark:text-rose-100">
                      <div><strong>ID:</strong> {data.what_learned.incident_summary.incident_id}</div>
                      <div><strong>Resolution Time:</strong> {data.what_learned.incident_summary.resolution_time}</div>
                      <div><strong>Root Cause:</strong> {data.what_learned.incident_summary.root_cause}</div>
                      <div><strong>Resolution:</strong> {data.what_learned.incident_summary.resolution}</div>
                    </div>
                  </div>
                )}
                
                {data.what_learned.key_learnings && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300 mb-2">Key Learnings</div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-rose-900 dark:text-rose-100">
                      {data.what_learned.key_learnings.map((learning: string, i: number) => (
                        <li key={i}>{learning}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                {data.what_learned.pattern_identified && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300 mb-2">Pattern Identified</div>
                    <p className="text-sm text-rose-900 dark:text-rose-100">{data.what_learned.pattern_identified}</p>
                  </div>
                )}
              </div>
            )}
            
            {/* How it learned */}
            {data.how_learned && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-rose-900 dark:text-rose-100 flex items-center">
                  <span className="w-2 h-2 bg-rose-500 rounded-full mr-2"></span>
                  How It Learned
                </h4>
                
                {data.how_learned.learning_methods && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300 mb-2">Learning Methods</div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-rose-900 dark:text-rose-100">
                      {data.how_learned.learning_methods.map((method: string, i: number) => (
                        <li key={i}>{method}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                {data.how_learned.knowledge_updates && (
                  <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300 mb-2">Knowledge Updates</div>
                    <div className="space-y-1">
                      {data.how_learned.knowledge_updates.map((update: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-xs">
                          <span className="text-rose-900 dark:text-rose-100">{update.type}</span>
                          <Badge variant="outline" className="bg-rose-100 text-rose-800">{update.status}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* Recommendations */}
            {data.recommendations && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-rose-900 dark:text-rose-100 flex items-center">
                  <span className="w-2 h-2 bg-rose-500 rounded-full mr-2"></span>
                  Recommendations
                </h4>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {data.recommendations.immediate && (
                    <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                      <div className="text-xs font-medium text-red-600 mb-2">🔴 Immediate</div>
                      <ul className="list-disc list-inside space-y-1 text-xs text-rose-900 dark:text-rose-100">
                        {data.recommendations.immediate.map((rec: string, i: number) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {data.recommendations.short_term && (
                    <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                      <div className="text-xs font-medium text-amber-600 mb-2">🟡 Short-term</div>
                      <ul className="list-disc list-inside space-y-1 text-xs text-rose-900 dark:text-rose-100">
                        {data.recommendations.short_term.map((rec: string, i: number) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {data.recommendations.long_term && (
                    <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-rose-200 dark:border-rose-700">
                      <div className="text-xs font-medium text-green-600 mb-2">🟢 Long-term</div>
                      <ul className="list-disc list-inside space-y-1 text-xs text-rose-900 dark:text-rose-100">
                        {data.recommendations.long_term.map((rec: string, i: number) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
            
            {/* Knowledge base status */}
            <div className="mt-4 flex flex-wrap gap-3">
              {data.knowledge_base_updated && (
                <div className="flex items-center space-x-2 bg-green-100 dark:bg-green-900/30 px-3 py-1 rounded-full">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <span className="text-xs text-green-800 dark:text-green-200">Knowledge Base Updated</span>
                </div>
              )}
              {data.runbook_updated && (
                <div className="flex items-center space-x-2 bg-green-100 dark:bg-green-900/30 px-3 py-1 rounded-full">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <span className="text-xs text-green-800 dark:text-green-200">Runbook Updated</span>
                </div>
              )}
              {data.similar_incidents_linked && (
                <div className="flex items-center space-x-2 bg-blue-100 dark:bg-blue-900/30 px-3 py-1 rounded-full">
                  <Activity className="h-4 w-4 text-blue-600" />
                  <span className="text-xs text-blue-800 dark:text-blue-200">{data.similar_incidents_linked} Similar Incidents Linked</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )
    }
    
    return null
  }

  return (
    <AppLayout>
      <div className="space-y-8">
        {/* Enhanced Hero Header */}
        <div className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-blue-500/10 via-purple-500/10 to-cyan-500/10 dark:from-blue-500/5 dark:via-purple-500/5 dark:to-cyan-500/5"></div>
          <div className="relative bg-white/50 dark:bg-gray-900/50 backdrop-blur-sm border border-gray-200/50 dark:border-gray-700/50 rounded-2xl p-8">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between space-y-6 lg:space-y-0">
              <div className="flex items-start space-x-4">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => navigate('/app/incidents')}
                  className="shrink-0 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back
                </Button>
                <div className="space-y-2">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                      <Monitor className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div>
                      <h1 className="text-3xl lg:text-4xl font-bold bg-gradient-to-r from-gray-900 via-blue-800 to-purple-800 dark:from-gray-100 dark:via-blue-200 dark:to-purple-200 bg-clip-text text-transparent">
                        Incident Execution
                      </h1>
                      <p className="text-lg text-muted-foreground">
                        Real-time analysis for <span className="font-mono font-semibold text-foreground">{executionLogs.incident_id}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-4 text-sm text-muted-foreground">
                    <div className="flex items-center space-x-1">
                      <Timer className="h-4 w-4" />
                      <span>Started {formatTimestamp(executionLogs.start_time)}</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Activity className="h-4 w-4" />
                      <span>Duration {formatDuration(executionLogs.duration_seconds)}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-col space-y-3">
                <Badge 
                  className={cn("text-sm px-4 py-2 font-medium shadow-lg", getStatusColor(executionLogs.status))}
                >
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  {executionLogs.status}
                </Badge>
                <div className="text-center">
                  <div className="text-2xl font-bold text-foreground">{executionLogs.logs.length}/{executionLogs.step_count}</div>
                  <div className="text-xs text-muted-foreground">Steps Available</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Enhanced Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="relative overflow-hidden group hover:shadow-lg transition-all duration-300">
            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/5 to-pink-500/5"></div>
            <CardContent className="relative p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="p-2 bg-purple-100 dark:bg-purple-900/30 rounded-lg">
                  <Clock className="h-5 w-5 text-purple-600 dark:text-purple-400" />
                </div>
                <Badge variant="outline" className="text-xs">Timing</Badge>
              </div>
              <div className="space-y-2">
                <div>
                  <div className="text-2xl font-bold text-foreground">
                    {formatDuration(executionLogs.duration_seconds)}
                  </div>
                  <div className="text-xs text-muted-foreground">Total Duration</div>
                </div>
                <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
                  <div className="text-sm text-muted-foreground">
                    Last updated {formatTimestamp(executionLogs.last_updated)}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="relative overflow-hidden group hover:shadow-lg transition-all duration-300">
            <div className="absolute inset-0 bg-gradient-to-br from-green-500/5 to-emerald-500/5"></div>
            <CardContent className="relative p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg">
                  <TrendingUp className="h-5 w-5 text-green-600 dark:text-green-400" />
                </div>
                <Badge variant="outline" className="text-xs">Performance</Badge>
              </div>
              <div className="space-y-2">
                <div>
                  <div className="text-2xl font-bold text-foreground">
                    {executionLogs.step_count}
                  </div>
                  <div className="text-xs text-muted-foreground">Total Steps</div>
                </div>
                <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
                  <div className="text-sm text-muted-foreground">
                    Avg: {(executionLogs.duration_seconds / executionLogs.step_count).toFixed(1)}s per step
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Integraite 6-Step Methodology Progress */}
        <Card className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/5 via-violet-500/5 to-rose-500/5"></div>
          <CardHeader className="relative pb-2">
            <CardTitle className="flex items-center space-x-2 text-lg">
              <div className="p-2 bg-gradient-to-r from-cyan-100 to-violet-100 dark:from-cyan-900/30 dark:to-violet-900/30 rounded-lg">
                <Layers className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              </div>
              <span>Integraite 6-Step Methodology</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="relative pt-4">
            {(() => {
              const methodologySteps = ['OBSERVE', 'UNDERSTAND', 'PLAN', 'ACT', 'VERIFY', 'LEARN']
              const completedSteps = executionLogs.logs
                .filter(log => methodologySteps.includes(log.step_type))
                .map(log => log.step_type)
              
              const stepConfig = [
                { key: 'OBSERVE', label: 'Observe', icon: Eye, color: 'cyan', description: 'Gather system state' },
                { key: 'UNDERSTAND', label: 'Understand', icon: Cpu, color: 'indigo', description: 'Analyze the problem' },
                { key: 'PLAN', label: 'Plan', icon: GitBranch, color: 'violet', description: 'Develop strategy' },
                { key: 'ACT', label: 'Act', icon: Zap, color: 'amber', description: 'Execute remediation' },
                { key: 'VERIFY', label: 'Verify', icon: CheckCircle2, color: 'teal', description: 'Confirm resolution' },
                { key: 'LEARN', label: 'Learn', icon: TrendingUp, color: 'rose', description: 'Document findings' }
              ]
              
              return (
                <div className="flex items-center justify-between space-x-2">
                  {stepConfig.map((step, index) => {
                    const isCompleted = completedSteps.includes(step.key)
                    const isActive = !isCompleted && completedSteps.length === index
                    const Icon = step.icon
                    
                    return (
                      <div key={step.key} className="flex-1 flex flex-col items-center">
                        <div className="flex items-center w-full">
                          <div className={cn(
                            "relative flex items-center justify-center w-12 h-12 rounded-full border-2 transition-all duration-500",
                            isCompleted 
                              ? `bg-${step.color}-100 dark:bg-${step.color}-900/30 border-${step.color}-400 dark:border-${step.color}-600`
                              : isActive
                                ? `bg-${step.color}-50 dark:bg-${step.color}-900/20 border-${step.color}-300 dark:border-${step.color}-700 animate-pulse`
                                : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600"
                          )}>
                            <Icon className={cn(
                              "h-5 w-5 transition-colors",
                              isCompleted || isActive
                                ? `text-${step.color}-600 dark:text-${step.color}-400`
                                : "text-gray-400 dark:text-gray-500"
                            )} />
                            {isCompleted && (
                              <div className="absolute -top-1 -right-1 w-4 h-4 bg-green-500 rounded-full flex items-center justify-center">
                                <CheckCircle2 className="h-3 w-3 text-white" />
                              </div>
                            )}
                            {isActive && (
                              <div className="absolute -top-1 -right-1 w-4 h-4 bg-blue-500 rounded-full animate-ping" />
                            )}
                          </div>
                          {index < stepConfig.length - 1 && (
                            <div className={cn(
                              "flex-1 h-0.5 mx-2 transition-colors duration-500",
                              isCompleted ? "bg-green-400 dark:bg-green-600" : "bg-gray-200 dark:bg-gray-700"
                            )} />
                          )}
                        </div>
                        <div className="mt-2 text-center">
                          <div className={cn(
                            "text-xs font-semibold",
                            isCompleted || isActive ? "text-foreground" : "text-muted-foreground"
                          )}>
                            {step.label}
                          </div>
                          <div className="text-xs text-muted-foreground hidden lg:block">
                            {step.description}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </CardContent>
        </Card>

        {/* Enhanced Execution Logs - Grouped by Methodology Steps */}
        <Card className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-gray-50/50 via-white to-gray-50/50 dark:from-gray-900/50 dark:via-gray-800/50 dark:to-gray-900/50"></div>
          <CardHeader className="relative">
            <CardTitle className="flex items-center space-x-2 text-xl">
              <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
                <Layers className="h-5 w-5 text-gray-600 dark:text-gray-400" />
              </div>
              <span>Execution Timeline</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="relative">
            <div className="space-y-3">
              {(() => {
                // Group logs by methodology steps
                const groupedSteps = groupLogsByMethodology(executionLogs.logs)
                
                return groupedSteps.map((group, groupIndex) => {
                  const { mainStep, childSteps } = group
                  const isExpanded = expandedSteps.has(mainStep.step_number)
                  const hasChildren = childSteps.length > 0 || (mainStep.data && (mainStep.data.what || mainStep.data.summary))
                  const isLatest = groupIndex === groupedSteps.length - 1
                  const isCompleted = mainStep.data?.status === 'completed'
                  
                  // Count tool calls
                  const toolCalls = childSteps.filter(s => s.step_type === 'TOOL_CALL').length
                  
                  // Get step title
                  const stepTitle = mainStep.data?.title || mainStep.step_type.replace('_', ' ')
                  
                  return (
                    <div key={mainStep.step_number} className="relative">
                      {/* Timeline Line */}
                      {groupIndex < groupedSteps.length - 1 && (
                        <div className="absolute left-5 top-10 w-0.5 h-[calc(100%+0.75rem)] bg-gray-200 dark:bg-gray-700"></div>
                      )}
                      
                      {/* Collapsed Step Card */}
                      <div 
                        className={cn(
                          "relative rounded-xl border transition-all duration-300 cursor-pointer hover:shadow-md",
                          isLatest && !isCompleted
                            ? "bg-primary/5 border-primary/30 shadow-md" 
                            : isCompleted 
                              ? "bg-gray-50/80 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700" 
                              : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700"
                        )}
                        onClick={() => toggleStep(mainStep.step_number)}
                      >
                        {/* Collapsed Header - Always Visible */}
                        <div className="flex items-center space-x-4 p-4">
                          {/* Step Icon */}
                          <div className={cn(
                            "flex items-center justify-center w-10 h-10 rounded-full border-2 transition-all flex-shrink-0",
                            isCompleted 
                              ? "bg-green-100 text-green-600 border-green-300 dark:bg-green-900/30 dark:text-green-400 dark:border-green-600" 
                              : isLatest
                                ? "bg-primary/20 text-primary border-primary/50 animate-pulse"
                                : "bg-gray-100 text-gray-500 border-gray-300 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-600"
                          )}>
                            {getStepIcon(mainStep.step_type)}
                          </div>
                          
                          {/* Step Name and Status */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold text-foreground">{stepTitle}</span>
                              {isCompleted && (
                                <CheckCircle2 className="h-4 w-4 text-green-500" />
                              )}
                              {isLatest && !isCompleted && (
                                <span className="text-xs text-primary font-medium">In Progress</span>
                              )}
                            </div>
                            {/* Mini info badges - only show count info when collapsed */}
                            {!isExpanded && (toolCalls > 0 || childSteps.length > 0) && (
                              <div className="flex items-center space-x-2 mt-1">
                                {toolCalls > 0 && (
                                  <span className="text-xs text-muted-foreground">
                                    {toolCalls} command{toolCalls > 1 ? 's' : ''} executed
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          
                          {/* Timestamp and Expand Icon */}
                          <div className="flex items-center space-x-3 flex-shrink-0">
                            <span className="text-xs text-muted-foreground">
                              {formatTimestamp(mainStep.timestamp)}
                            </span>
                            <div className={cn(
                              "w-6 h-6 rounded-full flex items-center justify-center transition-transform",
                              isExpanded && "rotate-180"
                            )}>
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            </div>
                          </div>
                        </div>
                        
                        {/* Expanded Content - Only visible when expanded */}
                        {isExpanded && (
                          <div className="border-t border-gray-200 dark:border-gray-700 max-h-[60vh] overflow-y-auto">
                            {/* What/How/Why Section */}
                            {mainStep.data && (mainStep.data.what || mainStep.data.how || mainStep.data.why) && (
                              <div className="p-4 space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                                  {mainStep.data.what && (
                                    <div className="p-3 bg-gray-100 dark:bg-gray-800 rounded-lg">
                                      <div className="text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">What</div>
                                      <div className="text-foreground">{mainStep.data.what}</div>
                                    </div>
                                  )}
                                  {mainStep.data.how && (
                                    <div className="p-3 bg-gray-100 dark:bg-gray-800 rounded-lg">
                                      <div className="text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">How</div>
                                      <div className="text-foreground">{mainStep.data.how}</div>
                                    </div>
                                  )}
                                  {mainStep.data.why && (
                                    <div className="p-3 bg-gray-100 dark:bg-gray-800 rounded-lg">
                                      <div className="text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">Why</div>
                                      <div className="text-foreground">{mainStep.data.why}</div>
                                    </div>
                                  )}
                                </div>
                                
                                {/* Summary for completed steps */}
                                {mainStep.data.status === 'completed' && mainStep.data.summary && (
                                  <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
                                    <div className="text-xs font-semibold text-green-700 dark:text-green-300 mb-1 uppercase tracking-wide">Summary</div>
                                    <div className="text-sm text-green-900 dark:text-green-100 whitespace-pre-wrap">{mainStep.data.summary}</div>
                                  </div>
                                )}
                              </div>
                            )}
                            
                            {/* Child Steps (Tool Calls, Results, etc.) */}
                            {childSteps.length > 0 && (
                              <div className="px-4 pb-4">
                                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                                  Execution Details ({childSteps.length} sub-steps)
                                </div>
                                <div className="space-y-2">
                                  {childSteps.map((childStep) => (
                                    <div 
                                      key={childStep.step_number}
                                      className={cn(
                                        "relative pl-6 py-2 border-l-2 rounded-r-lg",
                                        childStep.step_type === 'TOOL_CALL' 
                                          ? "border-purple-400 bg-purple-50/50 dark:bg-purple-900/10" 
                                          : childStep.step_type === 'TOOL_RESULT'
                                            ? "border-green-400 bg-green-50/50 dark:bg-green-900/10"
                                            : "border-gray-300 bg-gray-50/50 dark:bg-gray-800/50"
                                      )}
                                    >
                                      <div className="flex items-center justify-between mb-1">
                                        <div className="flex items-center space-x-2">
                                          <div className={cn(
                                            "w-6 h-6 rounded-full flex items-center justify-center",
                                            childStep.step_type === 'TOOL_CALL' 
                                              ? "bg-purple-200 dark:bg-purple-800" 
                                              : childStep.step_type === 'TOOL_RESULT'
                                                ? "bg-green-200 dark:bg-green-800"
                                                : "bg-gray-200 dark:bg-gray-700"
                                          )}>
                                            {getStepIcon(childStep.step_type)}
                                          </div>
                                          <Badge className={cn("text-xs", getStepTypeColor(childStep.step_type))}>
                                            {childStep.step_type.replace('_', ' ')}
                                          </Badge>
                                        </div>
                                        <span className="text-xs text-muted-foreground">
                                          {formatTimestamp(childStep.timestamp)}
                                        </span>
                                      </div>
                                      {/* Render child step data */}
                                      {renderLogData(childStep)}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })
              })()}
              
              {/* Completion Message */}
              {executionLogs.status === 'COMPLETED' && (
                <div className="text-center py-6 mt-4 border-t border-gray-200 dark:border-gray-700">
                  <div className="inline-flex items-center space-x-2 px-4 py-2 bg-green-100 dark:bg-green-900/30 rounded-full">
                    <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
                    <span className="text-sm font-medium text-green-800 dark:text-green-200">
                      Execution completed successfully
                    </span>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  )
}