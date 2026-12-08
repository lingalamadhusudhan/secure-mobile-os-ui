pipeline {
    agent any

    environment {
        IMAGE_NAME = "madhu58/graphene-limitations-explorer:latest"
        KUBECONFIG = "C:\\Users\\MADHUSUDHANLINGALA\\.kube\\config"
    }

    stages {
        stage('Check Tools') {
            steps {
                bat 'docker version'
                bat 'kubectl version --client'
            }
        }

        stage('Build Docker Image') {
            steps {
                bat "docker build -t %IMAGE_NAME% ."
            }
        }

        stage('Docker Login') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker-creds', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    bat 'echo %PASS% | docker login -u %USER% --password-stdin'
                }
            }
        }

        stage('Push Image') {
            steps {
                bat "docker push %IMAGE_NAME%"
            }
        }

        stage('Deploy to Kubernetes') {
            steps {
                bat 'kubectl apply -f k8s\\deployment.yaml'
                bat 'kubectl rollout restart deployment/graphene-explorer'
                bat 'kubectl rollout status deployment/graphene-explorer'
            }
        }
    }

    post {
        always {
            echo 'Pipeline finished'
        }
        success {
            echo 'Kubernetes rollout succeeded'
        }
        failure {
            echo 'Pipeline failed'
        }
    }
}