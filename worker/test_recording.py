#!/usr/bin/env python3
"""
Test script for recording a single model with detailed logging
"""
import os
import sys
import requests
import time
import json

def create_test_recording(username):
    """Create a test recording for a specific username"""
    try:
        # Get model info first
        response = requests.get(f'http://localhost:3001/api/models')
        if response.status_code != 200:
            print("❌ Failed to get models")
            return False
        
        models = response.json()
        target_model = None
        for model in models:
            if model.get('username') == username:
                target_model = model
                break
        
        if not target_model:
            print(f"❌ Model {username} not found")
            return False
        
        # Create recording job
        recording_data = {
            "modelId": target_model['id']
        }
        
        response = requests.post('http://localhost:3001/api/recordings', 
                               json=recording_data)
        
        if response.status_code == 200:
            job = response.json()
            print(f"✅ Created recording job for {username}")
            print(f"   Job ID: {job['id']}")
            print(f"   Status: {job['status']}")
            return True
        else:
            print(f"❌ Failed to create recording: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error: {e}")
        return False

def monitor_recording(username, duration=300):
    """Monitor recording for specified duration (seconds)"""
    print(f"🔍 Monitoring recording for {username} for {duration}s...")
    
    start_time = time.time()
    while time.time() - start_time < duration:
        try:
            response = requests.get('http://localhost:3001/api/recordings')
            if response.status_code == 200:
                jobs = response.json()
                
                for job in jobs:
                    model_username = job.get('model', {}).get('username')
                    if model_username == username:
                        status = job['status']
                        file_path = job.get('filePath')
                        file_size = job.get('fileSize', 0)
                        
                        size_mb = file_size / (1024*1024) if file_size else 0
                        
                        print(f"[{int(time.time() - start_time)}s] {username}: {status} | Size: {size_mb:.1f}MB | File: {os.path.basename(file_path) if file_path else 'None'}")
                        
                        if status == 'completed':
                            print(f"✅ Recording completed for {username}")
                            return True
                        elif status == 'stopped':
                            print(f"⏹️ Recording stopped for {username}")
                            return False
                        
            time.sleep(10)
            
        except Exception as e:
            print(f"❌ Monitor error: {e}")
            time.sleep(5)
    
    print(f"⏰ Monitoring period ended for {username}")
    return False

def check_files(username):
    """Check if recording files exist"""
    recordings_dir = '/Users/victorkhudyakov/cbdashboard/recordings'
    user_dir = os.path.join(recordings_dir, username)
    
    if os.path.exists(user_dir):
        files = [f for f in os.listdir(user_dir) if f.endswith('.mp4')]
        if files:
            print(f"📁 Found {len(files)} recording files:")
            for f in sorted(files):
                file_path = os.path.join(user_dir, f)
                size_mb = os.path.getsize(file_path) / (1024*1024)
                print(f"   • {f} ({size_mb:.1f}MB)")
            return True
        else:
            print(f"📁 No recording files found in {user_dir}")
    else:
        print(f"📁 Recording directory not found: {user_dir}")
    
    return False

def main():
    if len(sys.argv) != 2:
        print("Usage: python test_recording.py <username>")
        print("Example: python test_recording.py grace_bisho")
        return
    
    username = sys.argv[1]
    
    print(f"🧪 Testing recording for {username}")
    print("=" * 50)
    
    # Step 1: Create recording
    if not create_test_recording(username):
        return
    
    print()
    
    # Step 2: Monitor for 5 minutes
    success = monitor_recording(username, 300)
    
    print()
    
    # Step 3: Check files
    check_files(username)
    
    print()
    if success:
        print("✅ Test completed successfully")
    else:
        print("❌ Test failed")

if __name__ == '__main__':
    main()
