"""
SRE Agent Endpoint - Fully Autonomous 6-Step Methodology
Each step uses the LLM to autonomously decide and execute commands
"""
from fastapi import APIRouter, HTTPException, BackgroundTasks, Depends
from pydantic import BaseModel, Field, model_validator
from typing import Optional, List, Dict, Any
from datetime import datetime
import json
import asyncio
import os
from pathlib import Path

# LangChain imports
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage, ToolMessage
from langgraph.graph import StateGraph, END, MessagesState
from langgraph.prebuilt import ToolNode

from app.services.self_healing_sre_agent import (
    execute_ssh_command,
    close_servicenow_incident,
    IncidentLogger
)
from app.core.config import settings

router = APIRouter()

# ============================================================================
# MODELS
# ============================================================================

class TriggerAgentRequest(BaseModel):
    """Request model for triggering the SRE agent
    
    Accepts both ServiceNow webhook format and direct API format:
    - ServiceNow sends: number, sys_id
    - Direct API uses: incident_number, incident_id
    """
    # ServiceNow format fields (primary)
    number: Optional[str] = Field(default=None, description="ServiceNow incident number")
    sys_id: Optional[str] = Field(default=None, description="ServiceNow sys_id")
    
    # Alternative field names for direct API calls
    incident_id: Optional[str] = Field(default=None, description="Incident ID (alias for sys_id)")
    incident_number: Optional[str] = Field(default=None, description="Incident number (alias for number)")
    
    # Common fields
    short_description: str
    description: Optional[str] = ""
    priority: Optional[str] = "3"
    category: Optional[str] = ""
    subcategory: Optional[str] = ""
    server_ip: Optional[str] = None
    server_name: Optional[str] = None
    caller_id: Optional[str] = None
    
    @model_validator(mode='after')
    def normalize_fields(self):
        """Normalize field names - support both ServiceNow and direct API formats"""
        # Use number if incident_number not provided
        if not self.incident_number and self.number:
            self.incident_number = self.number
        elif not self.number and self.incident_number:
            self.number = self.incident_number
            
        # Use sys_id if incident_id not provided
        if not self.incident_id and self.sys_id:
            self.incident_id = self.sys_id
        elif not self.sys_id and self.incident_id:
            self.sys_id = self.incident_id
            
        # Ensure we have the required fields
        if not self.incident_number and not self.number:
            raise ValueError("Either 'number' or 'incident_number' must be provided")
        if not self.incident_id and not self.sys_id:
            raise ValueError("Either 'sys_id' or 'incident_id' must be provided")
            
        return self

class TriggerAgentResponse(BaseModel):
    """Response model for trigger agent endpoint"""
    status: str
    message: str
    incident_id: str
    execution_id: str

class AgentExecutionStatus(BaseModel):
    """Status of an agent execution"""
    execution_id: str
    incident_id: str
    status: str
    current_step: Optional[str] = None
    steps_completed: List[str] = []
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    error: Optional[str] = None

# ============================================================================
# IN-MEMORY STORAGE
# ============================================================================

agent_executions: Dict[str, AgentExecutionStatus] = {}

# ============================================================================
# STEP-SPECIFIC SYSTEM PROMPTS
# ============================================================================

STEP_PROMPTS = {
    "OBSERVE": """You are an SRE agent in the OBSERVE phase. Your goal is to gather system state and metrics.

INSTRUCTIONS:
1. Use SSH commands to gather information about the system state
2. Check CPU, memory, disk usage, and running processes
3. Look at system logs for errors
4. Gather network statistics if relevant
5. DO NOT fix anything yet - just observe and collect data

Available tools:
- execute_ssh_command: Run commands on the server to gather information

Be thorough but focused. Gather the key metrics needed to understand system health.""",

    "UNDERSTAND": """You are an SRE agent in the UNDERSTAND phase. Your goal is to analyze the data and identify the root cause.

INSTRUCTIONS:
1. Analyze the observations from the previous step
2. Correlate different metrics to identify patterns
3. Form hypotheses about the root cause
4. Use SSH commands to gather additional diagnostic information if needed
5. Document your analysis and reasoning

Think systematically about what could cause the reported issue.""",

    "PLAN": """You are an SRE agent in the PLAN phase. Your goal is to create a remediation plan.

INSTRUCTIONS:
1. Based on your analysis, determine the best remediation approach
2. Consider the risks and potential side effects
3. Outline the specific steps/commands you will execute
4. Consider rollback options if the fix doesn't work
5. You may use SSH to verify prerequisites before planning

Create a clear, actionable plan. Do not execute the fix yet.""",

    "ACT": """You are an SRE agent in the ACT phase. Your goal is to execute the remediation plan.

INSTRUCTIONS:
1. Execute the remediation commands identified in your plan
2. Monitor the output of each command
3. If something fails, assess whether to continue or stop
4. Log all actions taken for audit purposes

Execute carefully and methodically. This is where you fix the issue.""",

    "VERIFY": """You are an SRE agent in the VERIFY phase. Your goal is to verify the fix worked.

INSTRUCTIONS:
1. Run diagnostic commands to verify the issue is resolved
2. Check that the system is healthy (CPU, memory, services)
3. Verify the specific symptom that was reported is fixed
4. If verification fails, note what still needs attention

Be thorough in verification. Don't assume the fix worked - prove it.""",

    "LEARN": """You are an SRE agent in the LEARN phase. Your goal is to document learnings.

INSTRUCTIONS:
1. Summarize what was wrong and how it was fixed
2. Identify any preventive measures that could avoid this in the future
3. Note any patterns or recurring issues
4. If you have the incident number, close the ServiceNow incident with a summary

This is the final phase - document everything for future reference."""
}

STEP_DETAILS = {
    "OBSERVE": {
        "title": "Observing System State",
        "what": "Gathering system metrics, logs, and current state",
        "how": "Using SSH to execute diagnostic commands",
        "why": "To understand the current state before making changes"
    },
    "UNDERSTAND": {
        "title": "Analyzing Root Cause",
        "what": "Analyzing collected data to identify the problem",
        "how": "Correlating metrics, logs, and symptoms",
        "why": "To ensure we fix the actual cause, not just symptoms"
    },
    "PLAN": {
        "title": "Creating Remediation Plan",
        "what": "Developing a strategy to fix the identified issue",
        "how": "Designing safe remediation steps with rollback options",
        "why": "To ensure methodical and safe remediation"
    },
    "ACT": {
        "title": "Executing Remediation",
        "what": "Running the planned remediation commands",
        "how": "Executing commands and monitoring results",
        "why": "To resolve the incident and restore service"
    },
    "VERIFY": {
        "title": "Verifying Resolution",
        "what": "Confirming the fix worked and system is healthy",
        "how": "Running verification commands and health checks",
        "why": "To ensure the issue is truly resolved"
    },
    "LEARN": {
        "title": "Documenting Learnings",
        "what": "Recording what happened and how it was fixed",
        "how": "Summarizing findings and closing the incident",
        "why": "To improve future incident response"
    }
}

# ============================================================================
# AUTONOMOUS STEP EXECUTOR
# ============================================================================

class AutonomousStepExecutor:
    """Executes a single step autonomously using LangGraph"""
    
    def __init__(self, step_name: str, incident_context: Dict[str, Any], 
                 logger: IncidentLogger, server_ip: str,
                 previous_results: Dict[str, Any] = None):
        self.step_name = step_name
        self.incident_context = incident_context
        self.logger = logger
        self.server_ip = server_ip
        self.previous_results = previous_results or {}
        self.tools = [execute_ssh_command, close_servicenow_incident]
        self.tool_node = ToolNode(self.tools)
        self.commands_executed = []
        self.outputs = []
        
        # Initialize LLM
        self.llm = ChatOpenAI(
            model="gpt-4o",
            temperature=0,
            api_key=settings.OPENAI_API_KEY
        ).bind_tools(self.tools)
    
    def _build_context_message(self) -> str:
        """Build context message including incident details and previous step results"""
        context = f"""
INCIDENT DETAILS:
- Incident ID: {self.incident_context.get('incident_id', 'N/A')}
- Incident Number: {self.incident_context.get('incident_number', 'N/A')}
- Description: {self.incident_context.get('short_description', 'N/A')}
- Full Description: {self.incident_context.get('description', 'N/A')}
- Priority: {self.incident_context.get('priority', 'N/A')}
- Category: {self.incident_context.get('category', 'N/A')}
- Server IP: {self.server_ip}

"""
        if self.previous_results:
            context += "PREVIOUS STEP RESULTS:\n"
            for step, result in self.previous_results.items():
                context += f"\n--- {step} ---\n"
                if isinstance(result, dict):
                    context += f"Summary: {result.get('summary', 'N/A')}\n"
                    if result.get('commands'):
                        context += f"Commands executed: {len(result.get('commands', []))}\n"
                else:
                    context += f"{result}\n"
        
        context += f"\nNow execute the {self.step_name} phase. Use the available tools as needed."
        return context
    
    def _agent_node(self, state: MessagesState) -> MessagesState:
        """Agent node that calls the LLM"""
        messages = state["messages"]
        response = self.llm.invoke(messages)
        
        # Log if there are tool calls
        if hasattr(response, 'tool_calls') and response.tool_calls:
            for tool_call in response.tool_calls:
                self.logger.log_tool_call(
                    tool_name=tool_call['name'],
                    args=tool_call['args']
                )
        
        return {"messages": messages + [response]}
    
    def _executor_node(self, state: MessagesState) -> MessagesState:
        """Executor node that runs tools"""
        messages = state["messages"]
        last_message = messages[-1]
        
        # Get tool results
        tool_results = self.tool_node.invoke({"messages": [last_message]})
        
        # Log tool results and capture outputs
        if "messages" in tool_results:
            for msg in tool_results["messages"]:
                if isinstance(msg, ToolMessage):
                    result_content = msg.content
                    self.outputs.append({
                        "tool": msg.name,
                        "result": result_content[:500] if len(result_content) > 500 else result_content
                    })
                    
                    # Track commands
                    if msg.name == "execute_ssh_command":
                        self.commands_executed.append({
                            "command": "SSH command",
                            "output": result_content[:200]
                        })
                    
                    self.logger.log_tool_result(
                        tool_name=msg.name,
                        result=result_content[:500]
                    )
        
        return {"messages": messages + tool_results.get("messages", [])}
    
    def _should_continue(self, state: MessagesState) -> str:
        """Determine if we should continue the agent loop"""
        messages = state["messages"]
        last_message = messages[-1]
        
        if hasattr(last_message, 'tool_calls') and last_message.tool_calls:
            return "executor"
        return END
    
    def create_workflow(self) -> StateGraph:
        """Create the LangGraph workflow for this step"""
        workflow = StateGraph(MessagesState)
        
        workflow.add_node("agent", self._agent_node)
        workflow.add_node("executor", self._executor_node)
        
        workflow.set_entry_point("agent")
        
        workflow.add_conditional_edges(
            "agent",
            self._should_continue,
            {
                "executor": "executor",
                END: END
            }
        )
        
        workflow.add_edge("executor", "agent")
        
        return workflow.compile()
    
    async def execute(self) -> Dict[str, Any]:
        """Execute the step autonomously"""
        # Build messages
        system_prompt = STEP_PROMPTS[self.step_name]
        context_message = self._build_context_message()
        
        initial_state = {
            "messages": [
                SystemMessage(content=system_prompt),
                HumanMessage(content=context_message)
            ]
        }
        
        # Create and run workflow
        workflow = self.create_workflow()
        
        # Run the workflow (it will loop until no more tool calls)
        final_state = None
        try:
            # Run workflow - use ainvoke for async
            final_state = await asyncio.to_thread(
                workflow.invoke,
                initial_state,
                {"recursion_limit": 15}  # Limit iterations per step
            )
        except Exception as e:
            return {
                "success": False,
                "error": str(e),
                "summary": f"Error during {self.step_name}: {str(e)}",
                "commands": self.commands_executed,
                "outputs": self.outputs
            }
        
        # Extract final response
        final_response = ""
        if final_state and "messages" in final_state:
            for msg in reversed(final_state["messages"]):
                if isinstance(msg, AIMessage) and not msg.tool_calls:
                    final_response = msg.content
                    break
        
        return {
            "success": True,
            "summary": final_response,
            "commands": self.commands_executed,
            "outputs": self.outputs
        }

# ============================================================================
# BACKGROUND TASK - AUTONOMOUS 6-STEP EXECUTION
# ============================================================================

async def process_incident_with_agent(
    incident_id: str,
    incident_number: str,
    short_description: str,
    description: str,
    priority: str,
    category: str,
    subcategory: str,
    server_ip: str,
    server_name: str,
    caller_id: str,
    execution_id: str
):
    """
    Process an incident using the autonomous 6-step SRE methodology.
    Each step runs its own LangGraph workflow where the LLM decides what to do.
    """
    # Initialize logger and start incident logging
    logger = IncidentLogger()
    logger.current_incident_id = incident_number  # Use incident number as ID for consistency
    logger.current_session_logs = []
    
    # Update execution status
    agent_executions[execution_id] = AgentExecutionStatus(
        execution_id=execution_id,
        incident_id=incident_id,
        status="running",
        current_step="OBSERVE",
        steps_completed=[],
        started_at=datetime.utcnow().isoformat()
    )
    
    # Incident context for all steps
    incident_context = {
        "incident_id": incident_id,
        "incident_number": incident_number,
        "short_description": short_description,
        "description": description,
        "priority": priority,
        "category": category,
        "subcategory": subcategory,
        "server_name": server_name,
        "caller_id": caller_id
    }
    
    # Use provided server IP or try to extract from description, or use a default
    target_ip = server_ip
    if not target_ip:
        # Try to extract IP from description
        import re
        ip_pattern = r'\b(?:\d{1,3}\.){3}\d{1,3}\b'
        ip_match = re.search(ip_pattern, description or "")
        if ip_match:
            target_ip = ip_match.group(0)
        else:
            # Default IP for testing - this should be configured in production
            target_ip = "127.0.0.1"
    
    # Store results from each step to pass to the next
    step_results = {}
    
    # Define the 6 steps
    steps = ["OBSERVE", "UNDERSTAND", "PLAN", "ACT", "VERIFY", "LEARN"]
    
    try:
        for step in steps:
            # Update current step
            agent_executions[execution_id].current_step = step
            
            # Get step details
            details = STEP_DETAILS[step]
            
            # Log step start
            logger.log_step(
                step_type=step,
                data={
                    "title": details["title"],
                    "what": details["what"],
                    "how": details["how"],
                    "why": details["why"],
                    "status": "started",
                    "timestamp": datetime.utcnow().isoformat()
                }
            )
            
            print(f"\n{'='*60}")
            print(f"EXECUTING STEP: {step} - {details['title']}")
            print(f"{'='*60}")
            
            # Create and execute the autonomous step
            executor = AutonomousStepExecutor(
                step_name=step,
                incident_context=incident_context,
                logger=logger,
                server_ip=target_ip,
                previous_results=step_results
            )
            
            result = await executor.execute()
            
            # Store result for next step
            step_results[step] = result
            
            # Log step completion with results
            logger.log_step(
                step_type=step,
                data={
                    "title": details["title"],
                    "what": details["what"],
                    "how": details["how"],
                    "why": details["why"],
                    "status": "completed",
                    "success": result.get("success", False),
                    "summary": result.get("summary", ""),
                    "commands_executed": len(result.get("commands", [])),
                    "timestamp": datetime.utcnow().isoformat()
                }
            )
            
            # Mark step as completed
            agent_executions[execution_id].steps_completed.append(step)
            
            print(f"Step {step} completed. Success: {result.get('success', False)}")
            print(f"Summary: {result.get('summary', '')[:200]}...")
            
            # Add delay between steps (7 seconds as requested)
            if step != "LEARN":  # No delay after last step
                await asyncio.sleep(7)
        
        # Log incident completion so status shows as COMPLETED
        logger.log_step(
            step_type="INCIDENT_COMPLETED",
            data={
                "status": "COMPLETED",
                "summary": "All 6 steps of the SRE methodology have been executed successfully.",
                "total_steps": len(steps),
                "steps_completed": steps,
                "duration_seconds": (datetime.utcnow() - datetime.fromisoformat(agent_executions[execution_id].started_at)).total_seconds() if agent_executions[execution_id].started_at else 0,
                "timestamp": datetime.utcnow().isoformat()
            }
        )
        
        # Update final status
        agent_executions[execution_id].status = "completed"
        agent_executions[execution_id].completed_at = datetime.utcnow().isoformat()
        agent_executions[execution_id].current_step = None
        
        print(f"\n{'='*60}")
        print("ALL STEPS COMPLETED SUCCESSFULLY")
        print(f"{'='*60}")
        
    except Exception as e:
        print(f"Error in process_incident_with_agent: {str(e)}")
        import traceback
        traceback.print_exc()
        
        # Log error
        logger.log_step(
            step_type="ERROR",
            data={
                "title": "Agent Execution Failed",
                "error": str(e),
                "timestamp": datetime.utcnow().isoformat()
            }
        )
        
        # Update execution status
        agent_executions[execution_id].status = "failed"
        agent_executions[execution_id].error = str(e)
        agent_executions[execution_id].completed_at = datetime.utcnow().isoformat()

# ============================================================================
# ENDPOINTS
# ============================================================================

@router.post("/trigger-agent", response_model=TriggerAgentResponse)
async def trigger_agent(request: TriggerAgentRequest, background_tasks: BackgroundTasks):
    """
    Trigger the autonomous SRE agent to investigate and resolve an incident.
    
    The agent will execute 6 autonomous steps:
    1. OBSERVE - Gather system state and metrics
    2. UNDERSTAND - Analyze and identify root cause
    3. PLAN - Create remediation plan
    4. ACT - Execute remediation
    5. VERIFY - Verify the fix worked
    6. LEARN - Document learnings and close incident
    
    Each step uses an LLM to autonomously decide what commands to execute.
    """
    try:
        # Generate execution ID
        execution_id = f"exec_{request.incident_id}_{datetime.utcnow().strftime('%Y%m%d%H%M%S')}"
        
        # Start background task
        background_tasks.add_task(
            process_incident_with_agent,
            incident_id=request.incident_id,
            incident_number=request.incident_number,
            short_description=request.short_description,
            description=request.description or "",
            priority=request.priority or "3",
            category=request.category or "",
            subcategory=request.subcategory or "",
            server_ip=request.server_ip,
            server_name=request.server_name or "",
            caller_id=request.caller_id or "",
            execution_id=execution_id
        )
        
        return TriggerAgentResponse(
            status="started",
            message="SRE Agent triggered successfully. Executing 6-step autonomous methodology.",
            incident_id=request.incident_id,
            execution_id=execution_id
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to trigger agent: {str(e)}")

@router.get("/execution/{execution_id}", response_model=AgentExecutionStatus)
async def get_execution_status(execution_id: str):
    """Get the status of an agent execution"""
    if execution_id not in agent_executions:
        raise HTTPException(status_code=404, detail="Execution not found")
    
    return agent_executions[execution_id]

@router.get("/executions", response_model=List[AgentExecutionStatus])
async def list_executions():
    """List all agent executions"""
    return list(agent_executions.values())

@router.get("/incident/{incident_id}/logs")
async def get_incident_logs(incident_id: str):
    """Get the execution logs for a specific incident"""
    try:
        logs_file = Path("incident_logs.json")
        if not logs_file.exists():
            return {"incident_id": incident_id, "logs": []}
        
        with open(logs_file, 'r') as f:
            all_logs = json.load(f)
        
        # Filter logs for this incident
        incident_logs = [log for log in all_logs if log.get("incident_id") == incident_id]
        
        return {"incident_id": incident_id, "logs": incident_logs}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve logs: {str(e)}")

@router.get("/health")
async def health_check():
    """Health check endpoint for the SRE agent"""
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "version": "2.0.0",
        "methodology": "6-step autonomous (OBSERVE, UNDERSTAND, PLAN, ACT, VERIFY, LEARN)"
    }
