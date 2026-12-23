#!/usr/bin/env python3
import subprocess
import time
import requests
import json

def check_worker():
    """Check if worker is running"""
    try:
        result = subprocess.run(['pgrep', '-f', 'recorder.py'], capture_output=True, text=True)
        if result.returncode == 0:
            pids = result.stdout.strip().split('\n')
            return pids
        return []
    except:
        return []

def check_database():
    """Check database connection"""
    try:
        response = requests.get('http://localhost:3001/api/health', timeout=5)
        return response.status_code == 200
    except:
        return False

def check_recordings():
    """Check recording jobs"""
    try:
        response = requests.get('http://localhost:3001/api/recordings', timeout=5)
        if response.status_code == 200:
            jobs = response.json()
            return jobs
        return []
    except:
        return []

def main():
    print("🔍 Checking CB Dashboard Status...")
    print()
    
    # Check worker processes
    pids = check_worker()
    if pids:
        print(f"✅ Worker processes running: {', '.join(pids)}")
    else:
        print("❌ No worker processes found")
    
    # Check database
    db_ok = check_database()
    if db_ok:
        print("✅ Database API accessible")
    else:
        print("❌ Database API not accessible")
    
    # Check recordings
    jobs = check_recordings()
    if jobs:
        print(f"📊 Found {len(jobs)} recording jobs")
        
        # Group by status
        status_counts = {}
        for job in jobs:
            status = job.get('status', 'unknown')
            status_counts[status] = status_counts.get(status, 0) + 1
        
        for status, count in status_counts.items():
            emoji = "🟢" if status == "recording" else "⏳" if status == "waiting" else "🔴"
            print(f"  {emoji} {status}: {count}")
        
        # Show recent jobs
        print("\n📋 Recent recordings:")
        for job in jobs[:3]:
            username = job.get('model', {}).get('username', 'unknown')
            status = job.get('status', 'unknown')
            created = job.get('createdAt', 'unknown')[:19]
            print(f"  • {username} - {status} - {created}")
    else:
        print("❌ No recording jobs found or API not accessible")
    
    print()
    print("🔧 Recommendations:")
    
    if not pids:
        print("  • Start the worker: cd worker && python recorder.py")
    
    if not db_ok:
        print("  • Start the database: docker-compose up -d")
        print("  • Start the server: cd server && npm run dev")
    
    if not jobs and db_ok:
        print("  • Create a recording job through the web interface")

if __name__ == '__main__':
    main()
